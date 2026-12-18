// Correo por la API de Gmail (OAuth con refresh token). Docs: https://developers.google.com/gmail/api
// deno-lint-ignore-file no-explicit-any
import { aBase64, aBase64Url, desdeBase64Url, env } from '../base.ts';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export const configurado = () =>
  !!env('GMAIL_CLIENT_ID') && !!env('GMAIL_CLIENT_SECRET') && !!env('GMAIL_REFRESH_TOKEN');

let acceso: { valor: string; vence: number } | null = null;

async function token(): Promise<string> {
  if (acceso && acceso.vence > Date.now()) return acceso.valor;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env('GMAIL_CLIENT_ID'),
      client_secret: env('GMAIL_CLIENT_SECRET'),
      refresh_token: env('GMAIL_REFRESH_TOKEN'),
      grant_type: 'refresh_token',
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gmail no entregó acceso (${res.status}): ${j.error ?? ''} ${j.error_description ?? ''}`.trim());
  acceso = { valor: j.access_token, vence: Date.now() + ((j.expires_in ?? 3600) - 120) * 1000 };
  return acceso.valor;
}

async function api(ruta: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e: any = new Error(`Gmail ${res.status}: ${j.error?.message ?? ''}`);
    e.status = res.status;
    throw e;
  }
  return j;
}

export async function perfil(): Promise<{ email: string; historyId: string }> {
  const p = await api('/profile');
  return { email: String(p.emailAddress).toLowerCase(), historyId: String(p.historyId) };
}

/** Ids de mensajes nuevos en la bandeja desde el cursor. Sin cursor, parte desde ahora. */
export async function nuevos(cursor: string | null): Promise<{ ids: string[]; cursor: string }> {
  if (!cursor) return { ids: [], cursor: (await perfil()).historyId };
  const ids = new Set<string>();
  let pagina = '';
  let ultimo = cursor;
  try {
    do {
      const r = await api(`/history?startHistoryId=${cursor}&historyTypes=messageAdded&labelId=INBOX&maxResults=100${pagina ? `&pageToken=${pagina}` : ''}`);
      for (const h of r.history ?? []) for (const m of h.messagesAdded ?? []) ids.add(m.message.id);
      ultimo = String(r.historyId ?? ultimo);
      pagina = r.nextPageToken ?? '';
    } while (pagina && ids.size < 40);
  } catch (e: any) {
    if (e.status === 404) return { ids: [], cursor: (await perfil()).historyId }; // cursor vencido
    throw e;
  }
  return { ids: [...ids].slice(0, 40), cursor: ultimo };
}

function partesTexto(parte: any, acc: { plano: string; html: string }) {
  if (!parte) return;
  if (!parte.filename && parte.body?.data) {
    if (parte.mimeType === 'text/plain' && !acc.plano) acc.plano = desdeBase64Url(parte.body.data);
    if (parte.mimeType === 'text/html' && !acc.html) acc.html = desdeBase64Url(parte.body.data);
  }
  for (const p of parte.parts ?? []) partesTexto(p, acc);
}

/** Quita la parte citada de una respuesta ("El lunes ... escribió:"). */
function sinCitas(texto: string): string {
  const lineas = texto.replace(/\r/g, '').split('\n');
  const corte = lineas.findIndex((l) =>
    /^(El|On)\s.+(escribió|wrote):\s*$/i.test(l.trim()) || /^-{2,}\s*(Mensaje original|Original Message)/i.test(l.trim()) || /^>/.test(l));
  return (corte >= 0 ? lineas.slice(0, corte) : lineas).join('\n').trim();
}

export async function leer(id: string) {
  const m = await api(`/messages/${id}?format=full`);
  const enc = (n: string) => (m.payload?.headers ?? []).find((h: any) => h.name.toLowerCase() === n.toLowerCase())?.value ?? '';
  const acc = { plano: '', html: '' };
  partesTexto(m.payload, acc);
  const texto = acc.plano || acc.html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+\n/g, '\n');
  const de = enc('From');
  return {
    id: m.id as string,
    hilo: m.threadId as string,
    etiquetas: (m.labelIds ?? []) as string[],
    deEmail: (de.match(/<([^>]+)>/)?.[1] ?? de).trim().toLowerCase(),
    deNombre: de.replace(/<[^>]+>/, '').replace(/"/g, '').trim() || null,
    asunto: enc('Subject'),
    messageId: enc('Message-ID') || enc('Message-Id'),
    referencias: enc('References'),
    texto: sinCitas(texto).slice(0, 4000),
  };
}

/** ¿Vale la pena que la IA conteste este correo? */
export function esCorreoDePersona(m: { etiquetas: string[]; deEmail: string }, propio: string): boolean {
  if (m.deEmail === propio) return false;
  if (m.etiquetas.some((e) => ['SENT', 'DRAFT', 'SPAM', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS'].includes(e))) return false;
  return !/(no-?reply|mailer-daemon|postmaster|notifications?@|bounce)/i.test(m.deEmail);
}

const encabezado = (s: string) => s.replace(/[\r\n]+/g, ' ');
const asuntoUtf8 = (s: string) => `=?UTF-8?B?${aBase64(new TextEncoder().encode(encabezado(s)))}?=`;

export async function enviar(c: {
  para: string; asunto: string; texto: string; hilo?: string | null; responderA?: string | null; referencias?: string | null;
}): Promise<string> {
  const asunto = c.responderA && !/^re:/i.test(c.asunto) ? `Re: ${c.asunto}` : c.asunto;
  const lineas = [
    `To: ${encabezado(c.para)}`,
    `Subject: ${asuntoUtf8(asunto || 'Mensaje')}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];
  if (c.responderA) {
    lineas.push(`In-Reply-To: ${encabezado(c.responderA)}`);
    lineas.push(`References: ${encabezado([c.referencias, c.responderA].filter(Boolean).join(' '))}`);
  }
  const cuerpo = aBase64(new TextEncoder().encode(c.texto)).replace(/.{76}/g, '$&\r\n');
  const crudo = `${lineas.join('\r\n')}\r\n\r\n${cuerpo}`;
  const r = await api('/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw: aBase64Url(new TextEncoder().encode(crudo)), ...(c.hilo ? { threadId: c.hilo } : {}) }),
  });
  return String(r.id);
}
