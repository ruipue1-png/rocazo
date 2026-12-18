// Webhook de YCloud: mensajes que entran, ecos de lo que respondes desde el teléfono y estados de envío.
import { db, enSegundoPlano, esperar, json, negocio } from '../_compartido/base.ts';
import * as ycloud from '../_compartido/canales/ycloud.ts';
import { contacto, conversacion, darDeBaja, guardarEntrante, hayMasNuevo, pideBaja } from '../_compartido/conversaciones.ts';
import { responder } from '../_compartido/agente.ts';
import { enviar } from '../_compartido/enviar.ts';

const ESTADOS: Record<string, string> = { sent: 'enviado', delivered: 'entregado', read: 'leido', failed: 'fallido', undelivered: 'fallido' };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true, servicio: 'whatsapp' });
  const cuerpo = await req.text();
  if (!(await ycloud.firmaValida(cuerpo, req.headers.get('ycloud-signature')))) return json({ ok: false, error: 'firma' }, 401);

  const ev = ycloud.leerEvento(JSON.parse(cuerpo));

  if (ev.tipo === 'estado') {
    const estado = ESTADOS[ev.estado];
    if (estado) await db.from('mensajes').update({ estado_envio: estado, ...(ev.error ? { error: ev.error } : {}) }).eq('canal', 'whatsapp').eq('id_externo', ev.id);
    return json({ ok: true });
  }

  if ((ev.tipo === 'entrante' || ev.tipo === 'eco') && !ycloud.esNuestroNumero(ev.nuestro)) {
    return json({ ok: true, ignorado: 'otro número de la cuenta' });
  }

  if (ev.tipo === 'eco') {
    // Respondiste desde la app de WhatsApp Business: queda en la bandeja y la IA se calla en esa conversación.
    const c = await contacto({ telefono: ev.para }, { origen: 'whatsapp' });
    const conv = await conversacion(c.id, 'whatsapp');
    const { error } = await db.from('mensajes').insert({
      conversacion_id: conv.id, canal: 'whatsapp', direccion: 'sale', autor: 'humano', texto: ev.texto,
      id_externo: ev.id, estado_envio: 'enviado', meta: { desde_telefono: true },
    });
    if (!error) await db.from('conversaciones').update({ estado: 'humano', ia_activa: false, ultimo_mensaje_en: new Date().toISOString() }).eq('id', conv.id);
    return json({ ok: true });
  }

  if (ev.tipo !== 'entrante') return json({ ok: true, ignorado: ev.nombre });

  const n = await negocio();
  const c = await contacto({ telefono: ev.de }, { nombre: ev.nombre, origen: ev.referido ? 'anuncio' : 'whatsapp' });
  const conv = await conversacion(c.id, 'whatsapp');
  const m = await guardarEntrante(conv, {
    texto: ev.texto, tipo: ev.tipoMensaje, media_url: ev.media, id_externo: ev.id,
    meta: ev.referido ? { referido: ev.referido } : {},
  });
  if (!m) return json({ ok: true, repetido: true });

  if (pideBaja(ev.texto)) {
    await darDeBaja(c.id, 'lo pidió por WhatsApp');
    enSegundoPlano(enviar({ conversacion_id: conv.id, autor: 'sistema', texto: `Listo, no te volveremos a escribir. Si nos necesitas, aquí estamos. ${n.nombre}` }));
    return json({ ok: true, baja: true });
  }

  // Regla 2 y 5: respondemos 200 al tiro y la IA contesta después de 4 s, una sola vez por ráfaga.
  enSegundoPlano((async () => {
    await esperar(4000);
    if (await hayMasNuevo(conv.id, m)) return;
    await responder(conv.id);
  })());
  return json({ ok: true });
});
