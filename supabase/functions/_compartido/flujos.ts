// Motor de flujos: inscribe contactos y avanza cada ejecución paso a paso. Ver PLANO.md sección 7.
// deno-lint-ignore-file no-explicit-any
import { db, enHorario, evento, negocio, primerNombre, siguienteApertura, type Negocio } from './base.ts';
import { conversacion } from './conversaciones.ts';
import { enviar } from './enviar.ts';

export type Disparador = 'lead_nuevo' | 'carrito_abandonado' | 'pedido_creado' | 'pedido_entregado' | 'manual';

/** Inscribe al contacto en todos los flujos activos de ese disparador. Un ciclo se inscribe una sola vez. */
export async function inscribir(disparador: Disparador, contactoId: string, ciclo: string, contexto: Record<string, unknown> = {}) {
  const { data: c } = await db.from('contactos').select('baja').eq('id', contactoId).single();
  if (!c || c.baja) return 0;
  const { data: flujos } = await db.from('flujos').select('id').eq('disparador', disparador).eq('activo', true);
  let inscritos = 0;
  for (const f of flujos ?? []) {
    const { error } = await db.from('flujo_ejecuciones')
      .insert({ flujo_id: f.id, contacto_id: contactoId, ciclo, contexto, proximo_en: new Date().toISOString() });
    if (!error) inscritos++;
  }
  return inscritos;
}

async function comproDesde(contactoId: string, desde: string): Promise<boolean> {
  const { data } = await db.from('pedidos').select('id').eq('contacto_id', contactoId).gt('creado_en_shopify', desde).limit(1);
  return (data?.length ?? 0) > 0;
}

function variable(v: string, contacto: any, contexto: any, n: Negocio): string {
  return v
    .replace('{nombre}', primerNombre(contacto.nombre) || 'hola')
    .replace('{carrito_url}', String(contexto.carrito_url ?? n.tienda_url ?? ''))
    .replace('{producto}', String(contexto.producto ?? 'tu pedido'))
    .replace('{tienda}', String(n.nombre ?? ''));
}

function duracionMs(paso: any, prueba: boolean): number {
  const s = (Number(paso.dias ?? 0) * 86400) + (Number(paso.horas ?? 0) * 3600) + (Number(paso.minutos ?? 0) * 60);
  return (prueba ? s / 17280 : s) * 1000; // modo prueba: 1 día = 5 segundos (la recompra del día 24 llega en 2 min)
}

const en = (ms: number) => new Date(Date.now() + ms).toISOString();

async function procesar(ej: any, flujos: Map<string, any>, n: Negocio) {
  const flujo = flujos.get(ej.flujo_id);
  const historial = [...(ej.historial ?? [])];
  const cambios: Record<string, unknown> = {};
  const nota = (paso: number, resultado: string) => historial.push({ paso, resultado, en: new Date().toISOString() });

  if (!flujo?.activo) {
    await db.from('flujo_ejecuciones').update({ proximo_en: en(10 * 60 * 1000) }).eq('id', ej.id);
    return 'pausada';
  }
  const { data: contacto } = await db.from('contactos').select('*').eq('id', ej.contacto_id).single();
  const prueba = !!ej.contexto?.prueba;

  const salir = async (motivo: string) => {
    nota(ej.paso_actual, `salió: ${motivo}`);
    await db.from('flujo_ejecuciones').update({ estado: 'salio', error: motivo, historial }).eq('id', ej.id);
    return 'salio';
  };
  if (!contacto) return salir('contacto borrado');
  if (contacto.baja && flujo.salir_si?.includes('baja')) return salir('baja');
  if (flujo.salir_si?.includes('compra') && await comproDesde(contacto.id, ej.creado)) return salir('compró');

  let i = ej.paso_actual;
  for (let vueltas = 0; vueltas < 10; vueltas++) {
    const paso = flujo.pasos?.[i];
    if (!paso || paso.tipo === 'fin') {
      nota(i, 'terminó');
      Object.assign(cambios, { estado: 'terminada' });
      break;
    }
    if (paso.tipo === 'esperar') {
      nota(i, 'esperando');
      Object.assign(cambios, { paso_actual: i + 1, proximo_en: en(duracionMs(paso, prueba)) });
      break;
    }
    if (paso.tipo === 'condicion') {
      const cumple = paso.si === 'compro' ? await comproDesde(contacto.id, ej.creado)
        : paso.si === 'tiene_compras' ? await comproDesde(contacto.id, '1970-01-01T00:00:00Z')
        : false;
      if (cumple) {
        nota(i, 'ya compró: termina');
        Object.assign(cambios, { estado: 'terminada' });
        break;
      }
      i++;
      continue;
    }
    if (paso.tipo === 'enviar_plantilla' || paso.tipo === 'enviar_correo') {
      // Horario y tope por hora: si no toca ahora, se reintenta más tarde sin avanzar.
      if (!prueba && flujo.solo_en_horario && !enHorario(n)) {
        Object.assign(cambios, { paso_actual: i, proximo_en: siguienteApertura(n).toISOString() });
        break;
      }
      const { count } = await db.from('mensajes').select('id', { count: 'exact', head: true })
        .eq('autor', 'flujo').eq('meta->>flujo_id', flujo.id).gt('creado', en(-60 * 60 * 1000));
      if (!prueba && (count ?? 0) >= flujo.max_por_hora) {
        Object.assign(cambios, { paso_actual: i, proximo_en: en(5 * 60 * 1000) });
        break;
      }
      const canal = paso.tipo === 'enviar_plantilla' ? 'whatsapp' : 'correo';
      if ((canal === 'whatsapp' && !contacto.telefono) || (canal === 'correo' && !contacto.email)) {
        nota(i, `sin ${canal === 'whatsapp' ? 'teléfono' : 'correo'}: se salta`);
        i++;
        continue;
      }
      const conv = await conversacion(contacto.id, canal);
      const meta = { flujo_id: flujo.id, ejecucion_id: ej.id, paso: i, asunto: paso.asunto ? variable(paso.asunto, contacto, ej.contexto, n) : undefined };
      const r = canal === 'whatsapp'
        ? await enviar({
          conversacion_id: conv.id, autor: 'flujo', meta,
          plantilla: { nombre: paso.plantilla, idioma: paso.idioma, variables: (paso.variables ?? []).map((v: string) => variable(v, contacto, ej.contexto, n)) },
        })
        : await enviar({ conversacion_id: conv.id, autor: 'flujo', meta, texto: variable(String(paso.cuerpo ?? ''), contacto, ej.contexto, n) });
      if (!r.ok) {
        if (r.error === 'baja') return salir('baja');
        if (r.error === 'modo_prueba') { nota(i, 'modo prueba: no se envió'); i++; continue; }
        const intentos = (ej.intentos ?? 0) + 1;
        nota(i, `falló: ${r.error}`);
        Object.assign(cambios, intentos >= 3
          ? { estado: 'error', error: r.error, intentos }
          : { paso_actual: i, proximo_en: en(10 * 60 * 1000), intentos, error: r.error });
        break;
      }
      nota(i, `envió ${paso.plantilla ?? 'correo'}`);
      i++;
      continue;
    }
    nota(i, `paso desconocido: ${paso.tipo}`);
    i++;
  }
  await db.from('flujo_ejecuciones').update({ paso_actual: i, ...cambios, historial }).eq('id', ej.id);
  return String(cambios.estado ?? 'avanzó');
}

/** Lo llama el reloj cada minuto: hasta 50 ejecuciones vencidas. */
export async function avanzar(): Promise<number> {
  const { data: tomadas, error } = await db.rpc('tomar_ejecuciones', { p_limite: 50 });
  if (error) throw new Error(`tomar_ejecuciones: ${error.message}`);
  if (!tomadas?.length) return 0;
  const n = await negocio();
  const { data: lista } = await db.from('flujos').select('*');
  const flujos = new Map<string, any>((lista ?? []).map((f: any) => [f.id, f]));
  for (const ej of tomadas) {
    try { await procesar(ej, flujos, n); }
    catch (e: any) {
      await evento('error', 'flujos', { ejecucion_id: ej.id, error: String(e?.message ?? e) });
      await db.from('flujo_ejecuciones').update({ proximo_en: en(10 * 60 * 1000), error: String(e?.message ?? e).slice(0, 300) }).eq('id', ej.id);
    }
  }
  return tomadas.length;
}

/** Carritos sin pedido después de 60 minutos: se marcan y entran al flujo. */
export async function detectarCarritos(): Promise<number> {
  const hace60 = en(-60 * 60 * 1000);
  const hace7d = en(-7 * 24 * 60 * 60 * 1000);
  const { data } = await db.from('carritos').select('*')
    .eq('abandonado', false).eq('recuperado', false).not('contacto_id', 'is', null)
    .lt('actualizado_en_shopify', hace60).gt('actualizado_en_shopify', hace7d).limit(50);
  for (const c of data ?? []) {
    await db.from('carritos').update({ abandonado: true }).eq('id', c.id);
    await inscribir('carrito_abandonado', c.contacto_id, `carrito-${c.id}`, {
      carrito_url: c.url_recuperacion, producto: c.productos?.[0]?.titulo, total: c.total,
    });
  }
  return data?.length ?? 0;
}
