// Contactos, conversaciones y mensajes entrantes: un solo camino para todos los canales.
// deno-lint-ignore-file no-explicit-any
import { db } from './base.ts';

export type Canal = 'whatsapp' | 'correo' | 'web' | 'meli';

type Llave = { telefono?: string | null; email?: string | null; web_id?: string | null; meli_id?: string | null; shopify_id?: string | null };

/** Busca el contacto por su llave (teléfono, correo, etc.) o lo crea. Completa lo que falte. */
export async function contacto(llave: Llave, datos: { nombre?: string | null; origen?: string } = {}): Promise<any> {
  const campos = (['shopify_id', 'telefono', 'email', 'web_id', 'meli_id'] as const)
    .filter((k) => llave[k]);
  if (!campos.length) throw new Error('contacto sin llave');
  if (llave.email) llave.email = llave.email.trim().toLowerCase();

  for (const k of campos) {
    const { data } = await db.from('contactos').select('*').eq(k, llave[k]).maybeSingle();
    if (data) {
      const cambios: Record<string, unknown> = {};
      for (const c of campos) if (!data[c]) cambios[c] = llave[c];
      if (!data.nombre && datos.nombre) cambios.nombre = datos.nombre;
      if (Object.keys(cambios).length) {
        const { data: act } = await db.from('contactos').update(cambios).eq('id', data.id).select('*').maybeSingle();
        return act ?? data;
      }
      return data;
    }
  }
  const nuevo = { ...Object.fromEntries(campos.map((k) => [k, llave[k]])), nombre: datos.nombre ?? null, origen: datos.origen ?? null };
  const { data, error } = await db.from('contactos').insert(nuevo).select('*').single();
  if (!error) return data;
  // Otro mensaje lo creó al mismo tiempo: se lee de nuevo.
  const { data: otra } = await db.from('contactos').select('*').eq(campos[0], llave[campos[0]]).maybeSingle();
  if (otra) return otra;
  throw new Error(`No pude crear el contacto: ${error.message}`);
}

/** La conversación abierta de ese contacto en ese canal, o una nueva. */
export async function conversacion(contactoId: string, canal: Canal, hilo?: string | null): Promise<any> {
  const buscar = () => db.from('conversaciones').select('*')
    .eq('contacto_id', contactoId).eq('canal', canal).neq('estado', 'cerrada').maybeSingle();
  const { data } = await buscar();
  if (data) {
    if (hilo && data.hilo_externo !== hilo) await db.from('conversaciones').update({ hilo_externo: hilo }).eq('id', data.id);
    return data;
  }
  const { data: nueva, error } = await db.from('conversaciones')
    .insert({ contacto_id: contactoId, canal, hilo_externo: hilo ?? null }).select('*').single();
  if (!error) return nueva;
  const { data: otra } = await buscar();
  if (otra) return otra;
  throw new Error(`No pude abrir la conversación: ${error.message}`);
}

/** Regla 1: el mensaje se guarda antes de procesarlo. Devuelve null si ya existía (webhook repetido). */
export async function guardarEntrante(conv: any, m: {
  texto?: string | null; tipo?: string; media_url?: string | null; id_externo?: string | null; meta?: Record<string, unknown>;
}): Promise<any | null> {
  const { data, error } = await db.from('mensajes').insert({
    conversacion_id: conv.id,
    canal: conv.canal,
    direccion: 'entra',
    autor: 'cliente',
    tipo: m.tipo ?? 'texto',
    texto: m.texto ?? null,
    media_url: m.media_url ?? null,
    id_externo: m.id_externo ?? null,
    meta: m.meta ?? {},
  }).select('*').single();
  if (error) {
    if (error.code === '23505') return null;
    throw new Error(`No pude guardar el mensaje: ${error.message}`);
  }
  await db.rpc('marcar_entrante', {
    p_conversacion: conv.id,
    p_resumen: m.texto || `[${m.tipo ?? 'mensaje'}]`,
    p_ventana: conv.canal === 'whatsapp',
  });
  return data;
}

/** ¿Llegó otro mensaje del cliente después de este? (regla 5: ráfagas) */
export async function hayMasNuevo(conversacionId: string, mensaje: { id: string; creado: string }): Promise<boolean> {
  const { data } = await db.from('mensajes').select('id')
    .eq('conversacion_id', conversacionId).eq('direccion', 'entra')
    .gt('creado', mensaje.creado).neq('id', mensaje.id).limit(1);
  return (data?.length ?? 0) > 0;
}

const PALABRAS_BAJA = /^\s*(baja|stop|parar|no\s+m[aá]s(\s+mensajes)?|no\s+quiero\s+(m[aá]s\s+)?mensajes|desuscribir(me)?)\s*[.!]*\s*$/i;

export const pideBaja = (texto?: string | null) => !!texto && PALABRAS_BAJA.test(texto);

/** Regla 15: la baja saca al contacto de todos los flujos. */
export async function darDeBaja(contactoId: string, motivo: string) {
  await db.from('contactos').update({ baja: true, baja_motivo: motivo, baja_en: new Date().toISOString() }).eq('id', contactoId);
  await db.from('flujo_ejecuciones').update({ estado: 'salio', error: 'baja' })
    .eq('contacto_id', contactoId).eq('estado', 'activa');
}
