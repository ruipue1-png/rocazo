// Chat de la tienda web (la burbuja de pantallas/widget.js). Público, así que con candados:
// solo acepta el dominio de la tienda y máximo 10 mensajes por minuto por visitante (regla 16).
// deno-lint-ignore-file no-explicit-any
import { cors, db, enSegundoPlano, esperar, json, negocio } from '../_compartido/base.ts';
import { contacto, conversacion, guardarEntrante, hayMasNuevo } from '../_compartido/conversaciones.ts';
import { responder } from '../_compartido/agente.ts';
import { tienda } from '../_compartido/shopify.ts';

const host = (u?: string | null) => { try { return new URL(u!.startsWith('http') ? u! : `https://${u}`).host; } catch { return ''; } };

function origenPermitido(origen: string, tiendaUrl: string | null): boolean {
  const permitidos = [host(tiendaUrl), tienda()].filter(Boolean);
  if (!permitidos.length) return true; // sin tienda configurada todavía: modo prueba
  return permitidos.includes(host(origen));
}

const visitanteValido = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(v);

/** Sin `desde`: los últimos 50 (al abrir el chat). Con `desde`: lo nuevo, en orden. */
async function mensajesDe(convId: string, desde?: string | null) {
  let q = db.from('mensajes').select('id, autor, texto, creado').eq('conversacion_id', convId)
    .not('texto', 'is', null).order('creado', { ascending: !!desde }).limit(50);
  if (desde) q = q.gt('creado', desde);
  const { data } = await q;
  const lista = desde ? (data ?? []) : (data ?? []).reverse();
  return lista.map((m: any) => ({ ...m, autor: m.autor === 'cliente' ? 'cliente' : m.autor === 'humano' ? 'humano' : 'ia' }));
}

Deno.serve(async (req) => {
  const origen = req.headers.get('origin') ?? '';
  const n = await negocio();
  const h = cors(origenPermitido(origen, n.tienda_url) ? (origen || '*') : 'null');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  if (origen && !origenPermitido(origen, n.tienda_url)) return json({ ok: false, error: 'origen' }, 403, h);

  if (req.method === 'GET') {
    const url = new URL(req.url);
    const visitante = url.searchParams.get('visitante');
    if (!visitanteValido(visitante)) return json({ ok: false, mensajes: [] }, 400, h);
    const { data: c } = await db.from('contactos').select('id').eq('web_id', visitante).maybeSingle();
    if (!c) return json({ ok: true, mensajes: [] }, 200, h);
    const { data: conv } = await db.from('conversaciones').select('id').eq('contacto_id', c.id).eq('canal', 'web')
      .order('creado', { ascending: false }).limit(1).maybeSingle();
    return json({ ok: true, mensajes: conv ? await mensajesDe(conv.id, url.searchParams.get('desde')) : [] }, 200, h);
  }

  if (req.method !== 'POST') return json({ ok: false }, 405, h);
  const { visitante, texto } = await req.json().catch(() => ({}));
  const limpio = String(texto ?? '').trim().slice(0, 1000);
  if (!visitanteValido(visitante) || !limpio) return json({ ok: false, error: 'datos' }, 400, h);

  const c = await contacto({ web_id: visitante }, { origen: 'web' });
  const conv = await conversacion(c.id, 'web');
  const { count } = await db.from('mensajes').select('id', { count: 'exact', head: true })
    .eq('conversacion_id', conv.id).eq('direccion', 'entra').gt('creado', new Date(Date.now() - 60000).toISOString());
  if ((count ?? 0) >= 10) return json({ ok: false, error: 'Vas muy rápido. Espera un minuto.' }, 429, h);

  const m = await guardarEntrante(conv, { texto: limpio });
  enSegundoPlano((async () => {
    await esperar(2000);
    if (m && !(await hayMasNuevo(conv.id, m))) await responder(conv.id);
  })());
  return json({ ok: true, mensajes: m ? [{ id: m.id, autor: 'cliente', texto: m.texto, creado: m.creado }] : [] }, 200, h);
});
