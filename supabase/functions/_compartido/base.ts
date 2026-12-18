// Piezas comunes del motor: conexión a la base, respuestas, horario y teléfonos.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export const env = (k: string): string => (Deno.env.get(k) ?? '').trim();

function llaveServicio(): string {
  try {
    const nuevas = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
    const llave = nuevas.default ?? Object.values(nuevas)[0];
    if (typeof llave === 'string' && llave) return llave;
  } catch { /* sin llaves nuevas */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

export const db: any = createClient(env('SUPABASE_URL'), llaveServicio(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export type Negocio = Record<string, any>;

export async function negocio(): Promise<Negocio> {
  const { data, error } = await db.from('negocio').select('*').eq('id', 1).single();
  if (error) throw new Error(`No pude leer el negocio: ${error.message}`);
  return data;
}

// ---------- Respuestas HTTP ----------
export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export function cors(origen = '*'): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origen,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// ---------- Trabajo en segundo plano (regla 2: responder 200 al tiro) ----------
export function enSegundoPlano(tarea: Promise<unknown>): void {
  const segura = tarea.catch((e) => evento('error', 'segundo_plano', { error: String(e?.message ?? e) }));
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(segura);
}

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Seguridad ----------
export function igualesSeguro(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

/** Las llamadas del reloj y del instalador traen la clave interna. */
export function esInterno(req: Request): boolean {
  const clave = env('CRM_CLAVE');
  const recibida = req.headers.get('x-crm-clave') ?? '';
  return !!clave && igualesSeguro(clave, recibida);
}

export async function hmac(algoritmo: 'SHA-256', secreto: string, texto: string): Promise<Uint8Array> {
  const llave = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: algoritmo }, false, ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(texto)));
}

export const aHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function aBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export const aBase64Url = (b: Uint8Array) => aBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function desdeBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// ---------- Registro ----------
export async function evento(tipo: 'alerta' | 'error' | 'info', origen: string, detalle: Record<string, unknown> = {}) {
  console.log(`[${tipo}] ${origen}`, JSON.stringify(detalle));
  await db.from('eventos_sistema').insert({ tipo, origen, detalle }).then(() => {}, () => {});
}

export async function latido(nombre: string) {
  const n = await negocio();
  await db.from('negocio').update({ latidos: { ...(n.latidos ?? {}), [nombre]: new Date().toISOString() } }).eq('id', 1);
}

// ---------- Teléfonos ----------
/** Deja el teléfono como +56912345678. Devuelve null si no parece teléfono. */
export function telefonoE164(crudo: unknown, codigoPais = '56'): string | null {
  if (crudo === null || crudo === undefined) return null;
  const texto = String(crudo).trim();
  let digitos = texto.replace(/\D/g, '');
  if (!digitos) return null;
  if (texto.startsWith('+')) return digitos.length >= 8 ? `+${digitos}` : null;
  if (digitos.startsWith('00')) digitos = digitos.slice(2);
  else if (digitos.length <= 10 && !digitos.startsWith(codigoPais)) digitos = codigoPais + digitos.replace(/^0+/, '');
  return digitos.length >= 8 ? `+${digitos}` : null;
}

/** Números +5690000000X: de prueba, nunca salen a WhatsApp. */
export const esNumeroDePrueba = (tel?: string | null) => !!tel && /^\+5690000000\d$/.test(tel);

// ---------- Horario de atención ----------
function partesLocales(fecha: Date, zona: string) {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: zona, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(fecha);
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.find((x) => x.type === 'weekday')!.value);
  const hora = p.find((x) => x.type === 'hour')!.value.replace('24', '00');
  const minuto = p.find((x) => x.type === 'minute')!.value;
  return { dia, hhmm: `${hora}:${minuto}` };
}

export function enHorario(n: Negocio, fecha = new Date()): boolean {
  const h = n.horario_atencion ?? {};
  const { dia, hhmm } = partesLocales(fecha, n.zona_horaria || 'America/Santiago');
  const dias: number[] = h.dias ?? [1, 2, 3, 4, 5, 6];
  return dias.includes(dia) && hhmm >= (h.desde ?? '09:00') && hhmm < (h.hasta ?? '20:00');
}

export function siguienteApertura(n: Negocio, desde = new Date()): Date {
  const t = new Date(desde);
  for (let i = 0; i < 8 * 24 * 4; i++) {
    t.setMinutes(t.getMinutes() + 15);
    if (enHorario(n, t)) return t;
  }
  return new Date(desde.getTime() + 60 * 60 * 1000);
}

export function fechaLocal(n: Negocio, fecha = new Date()): string {
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: n.zona_horaria || 'America/Santiago', weekday: 'long', day: 'numeric', month: 'long',
    hour: '2-digit', minute: '2-digit',
  }).format(fecha);
}

export function primerNombre(nombre?: string | null): string {
  return (nombre ?? '').trim().split(/\s+/)[0] ?? '';
}
