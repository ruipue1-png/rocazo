// Mercado Libre: cada 5 minutos trae las preguntas sin responder y la IA las contesta.
// deno-lint-ignore-file no-explicit-any
import { esInterno, evento, json, latido } from '../_compartido/base.ts';
import * as meli from '../_compartido/canales/meli.ts';
import { contacto, conversacion, guardarEntrante } from '../_compartido/conversaciones.ts';
import { responder } from '../_compartido/agente.ts';

Deno.serve(async (req) => {
  if (!esInterno(req)) return json({ ok: false, error: 'clave' }, 401);
  if (!meli.configurado()) return json({ ok: true, omitido: 'Mercado Libre sin configurar' });
  await latido('meli');
  let respondidas = 0;
  // Máximo 6 por vuelta (tiempo límite de la función). Las demás siguen sin responder en Mercado Libre y entran en 5 min.
  const preguntas = (await meli.preguntasSinResponder()).slice(0, 6);
  for (const q of preguntas) {
    try {
      const c = await contacto({ meli_id: String(q.from?.id ?? q.id) }, { origen: 'meli' });
      const conv = await conversacion(c.id, 'meli', String(q.item_id));
      const publicacion = await meli.publicacion(String(q.item_id));
      const m = await guardarEntrante(conv, {
        texto: q.text, id_externo: String(q.id),
        meta: { pregunta_id: q.id, item_id: q.item_id, publicacion },
      });
      if (!m) continue; // ya estaba: la responde una persona desde la bandeja
      await responder(conv.id);
      respondidas++;
    } catch (e: any) {
      await evento('error', 'meli', { pregunta: q.id, error: String(e?.message ?? e) });
    }
  }
  return json({ ok: true, preguntas: preguntas.length, respondidas });
});
