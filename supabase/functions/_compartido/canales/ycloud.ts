// WhatsApp por YCloud (API v2). Docs: https://docs.ycloud.com/api-reference
// deno-lint-ignore-file no-explicit-any
import { aHex, env, hmac, igualesSeguro } from '../base.ts';

const API = 'https://api.ycloud.com/v2';
const EVENTOS = ['whatsapp.inbound_message.received', 'whatsapp.message.updated', 'whatsapp.smb.message.echoes'];

export const configurado = () => !!env('YCLOUD_API_KEY') && !!env('YCLOUD_NUMERO');

async function llamar(ruta: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { 'X-API-Key': env('YCLOUD_API_KEY'), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const texto = await res.text();
  let cuerpo: any = null;
  try { cuerpo = texto ? JSON.parse(texto) : null; } catch { cuerpo = { texto }; }
  if (!res.ok) {
    const msg = cuerpo?.error?.message ?? cuerpo?.message ?? texto.slice(0, 300);
    throw new Error(`YCloud ${res.status}: ${msg}`);
  }
  return cuerpo;
}

/** Firma del webhook: encabezado "YCloud-Signature: t=<segundos>,s=<hex>" = HMAC-SHA256(secreto, "t.cuerpo"). */
export async function firmaValida(cuerpo: string, encabezado: string | null): Promise<boolean> {
  const secreto = env('YCLOUD_WEBHOOK_SECRET');
  if (!secreto || !encabezado) return false;
  const partes = Object.fromEntries(encabezado.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(partes.t);
  if (!t || !partes.s || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const esperada = aHex(await hmac('SHA-256', secreto, `${t}.${cuerpo}`));
  return igualesSeguro(esperada, partes.s);
}

const e164 = (n?: string | null) => (n ? `+${String(n).replace(/\D/g, '')}` : null);

export type Evento =
  | { tipo: 'entrante'; id: string; de: string; nuestro: string | null; nombre: string | null; texto: string | null; tipoMensaje: string; media: string | null; referido: any }
  | { tipo: 'eco'; id: string; para: string; nuestro: string | null; texto: string | null }
  | { tipo: 'estado'; id: string; estado: string; error: string | null }
  | { tipo: 'otro'; nombre: string };

export function leerEvento(p: any): Evento {
  if (p?.type === 'whatsapp.inbound_message.received') {
    const m = p.whatsappInboundMessage ?? {};
    const tipoMensaje = String(m.type ?? 'text');
    const texto = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ??
      m.interactive?.list_reply?.title ?? m[tipoMensaje]?.caption ?? null;
    const media = m[tipoMensaje]?.link ?? m[tipoMensaje]?.url ?? null;
    return {
      tipo: 'entrante', id: String(m.wamid ?? m.id), de: e164(m.from)!, nuestro: e164(m.to), nombre: m.customerProfile?.name ?? null,
      texto, tipoMensaje: tipoMensaje === 'text' ? 'texto' : tipoMensaje, media, referido: m.referral ?? null,
    };
  }
  if (p?.type === 'whatsapp.smb.message.echoes') {
    const m = p.whatsappMessage ?? {};
    return { tipo: 'eco', id: String(m.wamid ?? m.id), para: e164(m.to)!, nuestro: e164(m.from), texto: m.text?.body ?? null };
  }
  if (p?.type === 'whatsapp.message.updated') {
    const m = p.whatsappMessage ?? {};
    const e = m.errors?.[0];
    const error = e ? [e.code ?? e.error_code, e.title, e.message ?? e.details].filter(Boolean).join(' · ') : (m.errorMessage ?? null);
    return { tipo: 'estado', id: String(m.wamid ?? m.id), estado: String(m.status ?? ''), error };
  }
  return { tipo: 'otro', nombre: String(p?.type ?? 'desconocido') };
}

/** Si la cuenta de YCloud tiene varios números, el CRM atiende solo el suyo. */
export function esNuestroNumero(numero: string | null): boolean {
  const propio = env('YCLOUD_NUMERO').replace(/\D/g, '');
  return !propio || !numero || numero.replace(/\D/g, '') === propio;
}

export async function enviarTexto(para: string, texto: string): Promise<string> {
  const r = await llamar('/whatsapp/messages/sendDirectly', {
    method: 'POST',
    body: JSON.stringify({ from: env('YCLOUD_NUMERO'), to: para, type: 'text', text: { body: texto } }),
  });
  return String(r?.wamid ?? r?.id ?? '');
}

export async function enviarPlantilla(para: string, nombre: string, idioma: string, variables: string[]): Promise<string> {
  const template: any = { name: nombre, language: { code: idioma, policy: 'deterministic' } };
  if (variables.length) {
    template.components = [{ type: 'body', parameters: variables.map((text) => ({ type: 'text', text: text || '-' })) }];
  }
  const r = await llamar('/whatsapp/messages/sendDirectly', {
    method: 'POST',
    body: JSON.stringify({ from: env('YCLOUD_NUMERO'), to: para, type: 'template', template }),
  });
  return String(r?.wamid ?? r?.id ?? '');
}

export type Plantilla = { nombre: string; idioma: string; categoria: string; estado: string; cuerpo: string; variables: number; componentes: any };

export async function plantillas(): Promise<Plantilla[]> {
  const todas: Plantilla[] = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const r = await llamar(`/whatsapp/templates?limit=100&page=${pagina}`);
    const items: any[] = r?.items ?? [];
    for (const t of items) {
      const cuerpo = (t.components ?? []).find((c: any) => String(c.type).toUpperCase() === 'BODY')?.text ?? '';
      const variables = new Set(String(cuerpo).match(/\{\{\s*\d+\s*\}\}/g) ?? []).size;
      todas.push({
        nombre: t.name, idioma: t.language, categoria: t.category ?? '', estado: t.status ?? '',
        cuerpo, variables, componentes: t.components ?? [],
      });
    }
    if (items.length < 100) break;
  }
  return todas;
}

export async function saldo(): Promise<number | null> {
  try {
    const r = await llamar('/balance');
    return typeof r?.amount === 'number' ? r.amount : Number(r?.amount ?? NaN);
  } catch { return null; }
}

/** El instalador lo usa: crea (o encuentra) el webhook en YCloud y devuelve su secreto. */
export async function asegurarWebhook(url: string): Promise<string> {
  const lista = await llamar('/webhookEndpoints?limit=100');
  const existente = (lista?.items ?? []).find((w: any) => w.url === url);
  if (existente?.secret) return existente.secret;
  const nuevo = await llamar('/webhookEndpoints', {
    method: 'POST',
    body: JSON.stringify({ url, enabledEvents: EVENTOS, description: 'CRM E2E' }),
  });
  return nuevo.secret;
}
