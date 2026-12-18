// Correo: cada 2 minutos revisa la bandeja de Gmail y la IA responde en el mismo hilo.
// deno-lint-ignore-file no-explicit-any
import { db, esInterno, evento, json, latido, negocio } from '../_compartido/base.ts';
import * as gmail from '../_compartido/canales/gmail.ts';
import { contacto, conversacion, guardarEntrante } from '../_compartido/conversaciones.ts';
import { responder } from '../_compartido/agente.ts';

const POR_VUELTA = 6;

Deno.serve(async (req) => {
  if (!esInterno(req)) return json({ ok: false, error: 'clave' }, 401);
  if (!gmail.configurado()) return json({ ok: true, omitido: 'correo sin configurar' });
  await latido('correo');
  const n = await negocio();
  const propio = (await gmail.perfil()).email;
  const { ids, cursor } = await gmail.nuevos(n.cursores?.gmail ?? null);
  // Máximo POR_VUELTA por corrida: cada respuesta tarda segundos y la función tiene tiempo límite.
  // Lo que no alcanza queda en fila para la próxima vuelta (2 min), no se pierde.
  const fila = [...new Set([...(n.cursores?.gmail_fila ?? []), ...ids])];
  const lote = fila.slice(0, POR_VUELTA);
  await db.from('negocio').update({ cursores: { ...(n.cursores ?? {}), gmail: cursor, gmail_fila: fila.slice(POR_VUELTA, 500) } }).eq('id', 1);

  let respondidos = 0;
  for (const id of lote) {
    try {
      const m = await gmail.leer(id);
      if (!gmail.esCorreoDePersona(m, propio) || !m.texto) continue;
      const c = await contacto({ email: m.deEmail }, { nombre: m.deNombre, origen: 'correo' });
      const conv = await conversacion(c.id, 'correo', m.hilo);
      const guardado = await guardarEntrante(conv, {
        texto: m.asunto ? `${m.asunto}\n\n${m.texto}` : m.texto, id_externo: m.id,
        meta: { asunto: m.asunto, hilo: m.hilo, message_id: m.messageId, referencias: m.referencias },
      });
      if (!guardado) continue;
      await responder(conv.id);
      respondidos++;
    } catch (e: any) {
      await evento('error', 'correo', { id, error: String(e?.message ?? e) });
    }
  }
  return json({ ok: true, nuevos: ids.length, en_fila: Math.max(0, fila.length - POR_VUELTA), respondidos });
});
