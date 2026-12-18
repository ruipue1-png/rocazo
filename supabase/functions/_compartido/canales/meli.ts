// Mercado Libre: preguntas de compradores. Docs: https://developers.mercadolibre.cl
// Ojo: desde nov-2026 crear apps nuevas pasa por formulario. Si no tienes app, este canal queda apagado.
// deno-lint-ignore-file no-explicit-any
import { db, env } from '../base.ts';

const API = 'https://api.mercadolibre.com';

export const configurado = () => !!env('MELI_CLIENT_ID') && !!env('MELI_CLIENT_SECRET');

let acceso: { valor: string; usuario: string; vence: number } | null = null;

/** El refresh token de Mercado Libre cambia en cada uso: se guarda el nuevo en la bóveda. */
async function token(): Promise<{ valor: string; usuario: string }> {
  if (acceso && acceso.vence > Date.now()) return acceso;
  const { data: guardado } = await db.rpc('leer_secreto', { p_nombre: 'meli_refresh_token' });
  const refresh = guardado || env('MELI_REFRESH_TOKEN');
  if (!refresh) throw new Error('Falta MELI_REFRESH_TOKEN');
  const res = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: env('MELI_CLIENT_ID'),
      client_secret: env('MELI_CLIENT_SECRET'),
      refresh_token: refresh,
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Libre no entregó acceso (${res.status}): ${j.message ?? j.error ?? ''}`);
  if (j.refresh_token) await db.rpc('guardar_secreto', { p_nombre: 'meli_refresh_token', p_valor: j.refresh_token });
  acceso = { valor: j.access_token, usuario: String(j.user_id), vence: Date.now() + ((j.expires_in ?? 21600) - 300) * 1000 };
  return acceso;
}

async function api(ruta: string, init: RequestInit = {}): Promise<any> {
  const t = await token();
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${t.valor}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Libre ${res.status}: ${j.message ?? JSON.stringify(j).slice(0, 200)}`);
  return j;
}

export async function preguntasSinResponder(): Promise<any[]> {
  const { usuario } = await token();
  const r = await api(`/questions/search?seller_id=${usuario}&status=UNANSWERED&api_version=4&sort_fields=date_created&sort_types=ASC&limit=20`);
  return r.questions ?? [];
}

export async function publicacion(itemId: string): Promise<{ titulo: string; precio: number; stock: number; link: string } | null> {
  try {
    const i = await api(`/items/${itemId}?attributes=title,price,available_quantity,permalink`);
    return { titulo: i.title, precio: i.price, stock: i.available_quantity, link: i.permalink };
  } catch { return null; }
}

export async function responder(preguntaId: string, texto: string): Promise<string> {
  await api('/answers', { method: 'POST', body: JSON.stringify({ question_id: Number(preguntaId), text: texto.slice(0, 2000) }) });
  return `respuesta-${preguntaId}`;
}
