// Semáforo del sistema: lo que falló antes en producción, revisado cada 15 minutos. Ver PLANO.md sección 9.
// deno-lint-ignore-file no-explicit-any
import { db, enHorario, env, evento, negocio } from './base.ts';
import { saldo as saldoOpenRouter } from './openrouter.ts';
import * as ycloud from './canales/ycloud.ts';
import * as gmail from './canales/gmail.ts';

type Revision = { clave: string; nombre: string; estado: 'verde' | 'amarillo' | 'rojo'; detalle: string };

const minutosDesde = (iso?: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 60000 : Infinity);

export async function revisar(): Promise<any> {
  const n = await negocio();
  const { data: r } = await db.rpc('resumen_panel');
  const panel: any = r ?? {};
  const revisiones: Revision[] = [];

  // 1. ¿Siguen llegando mensajes?
  const sinEntrar = minutosDesde(panel.ultimo_entrante);
  revisiones.push(!ycloud.configurado()
    ? { clave: 'entrantes', nombre: 'Mensajes que llegan', estado: 'amarillo', detalle: 'WhatsApp todavía no está conectado.' }
    : enHorario(n) && sinEntrar > 180
      ? { clave: 'entrantes', nombre: 'Mensajes que llegan', estado: 'rojo', detalle: `Hace ${Math.round(sinEntrar / 60)} h que no entra ningún mensaje en horario de atención. Revisa el webhook de YCloud.` }
      : { clave: 'entrantes', nombre: 'Mensajes que llegan', estado: 'verde', detalle: `${panel.entrantes_24h ?? 0} mensajes en 24 h.` });

  // 2. Saldo de la IA (regla 10).
  const saldo = await saldoOpenRouter();
  revisiones.push(saldo === null
    ? { clave: 'saldo_ia', nombre: 'Saldo de la IA', estado: 'amarillo', detalle: 'No pude consultar OpenRouter. Revisa OPENROUTER_API_KEY.' }
    : { clave: 'saldo_ia', nombre: 'Saldo de la IA', estado: saldo < 5 ? 'rojo' : saldo < 10 ? 'amarillo' : 'verde', detalle: `US$ ${saldo.toFixed(2)} disponibles en OpenRouter (lo menor entre tu saldo y el tope de la llave).` });

  // 3. ¿El reloj sigue latiendo?
  const sinLatido = minutosDesde(n.latidos?.reloj);
  revisiones.push({
    clave: 'reloj', nombre: 'Reloj de flujos', estado: sinLatido > 10 ? 'rojo' : 'verde',
    detalle: sinLatido === Infinity ? 'El reloj nunca ha corrido. Corre ./instalar de nuevo.' : `Último latido hace ${Math.round(sinLatido)} min.`,
  });

  // 4. Envíos fallidos.
  const fallidos = panel.fallidos_1h ?? 0;
  revisiones.push({ clave: 'envios', nombre: 'Envíos', estado: fallidos > 5 ? 'rojo' : fallidos > 0 ? 'amarillo' : 'verde', detalle: `${fallidos} envíos fallidos en la última hora.` });

  // 5. Turnos mudos (la IA no respondió).
  const turnos = panel.turnos_24h ?? 0;
  const mudos = panel.mudos_24h ?? 0;
  const pct = turnos ? (mudos / turnos) * 100 : 0;
  revisiones.push({ clave: 'mudos', nombre: 'Respuestas de la IA', estado: pct > 5 ? 'amarillo' : 'verde', detalle: `${mudos} de ${turnos} turnos sin respuesta en 24 h (${pct.toFixed(1)} %).` });

  // 6. Tamaño de la base (plan gratis: 500 MB).
  const mb = Number(panel.tamano_base_mb ?? 0);
  revisiones.push({ clave: 'base', nombre: 'Espacio de la base', estado: mb > 400 ? 'amarillo' : 'verde', detalle: `${mb} MB usados (el plan gratis trae 500 MB).` });

  // 7. Saldo de YCloud.
  if (ycloud.configurado()) {
    const s = await ycloud.saldo();
    if (s !== null) revisiones.push({ clave: 'saldo_whatsapp', nombre: 'Saldo de WhatsApp', estado: s < 5 ? 'amarillo' : 'verde', detalle: `US$ ${s.toFixed(2)} en YCloud.` });
  }

  const salud = { revisado: new Date().toISOString(), revisiones, saldo_openrouter: saldo };
  const antes: Revision[] = n.salud?.revisiones ?? [];
  await db.from('negocio').update({ salud }).eq('id', 1);

  // Aviso solo cuando algo PASA a rojo (no cada 15 minutos).
  const nuevasRojas = revisiones.filter((x) => x.estado === 'rojo' && antes.find((a) => a.clave === x.clave)?.estado !== 'rojo');
  if (nuevasRojas.length) {
    await evento('alerta', 'salud', { rojas: nuevasRojas });
    const para = n.alerta_correo || env('ALERTA_CORREO');
    if (para && gmail.configurado()) {
      await gmail.enviar({
        para, asunto: `CRM ${n.nombre}: ${nuevasRojas.map((x) => x.nombre).join(', ')}`,
        texto: nuevasRojas.map((x) => `• ${x.nombre}: ${x.detalle}`).join('\n') + '\n\nAbre la pantalla Salud del CRM o corre ./salud.',
      }).catch((e) => evento('error', 'salud_aviso', { error: String(e) }));
    }
  }
  return salud;
}
