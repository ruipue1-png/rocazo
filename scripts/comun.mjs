// Piezas que comparten ./instalar, ./probar, ./salud y ./actualizar.
import { readFileSync, existsSync, writeFileSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ENV = join(RAIZ, '.env.local');
export const SUPABASE_CLI = 'supabase@3.7.0';
export const VERCEL_CLI = 'vercel@69.4.0';

const color = (c) => (s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
export const verde = color(32), rojo = color(31), amarillo = color(33), gris = color(90), negrita = color(1);

export function leerEnv() {
  if (!existsSync(ENV)) return null;
  const vars = {};
  for (const linea of readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
  return vars;
}

/** Agrega o reemplaza una variable en .env.local (para lo que el instalador descubre solo). */
export function guardarEnv(nombre, valor) {
  const texto = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
  const re = new RegExp(`^${nombre}=.*$`, 'm');
  if (re.test(texto)) writeFileSync(ENV, texto.replace(re, `${nombre}=${valor}`));
  else appendFileSync(ENV, `${texto.endsWith('\n') || !texto ? '' : '\n'}${nombre}=${valor}\n`);
}

/** Corre un comando y devuelve su salida. Nunca imprime las llaves. */
export function correr(cmd, args, { env = {}, silencioso = true, permitirError = false } = {}) {
  const r = spawnSync(cmd, args, {
    cwd: RAIZ, encoding: 'utf8', shell: process.platform === 'win32',
    env: { ...process.env, ...env }, stdio: silencioso ? 'pipe' : 'inherit', maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0 && !permitirError) {
    const salida = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n');
    const visibles = args.map((a, i) => (['--password', '--token', '-p'].includes(args[i - 1]) ? '***' : a));
    throw new Error(`Falló: ${cmd} ${visibles.join(' ')}\n${salida}`);
  }
  return `${r.stdout ?? ''}`;
}

/** Supabase CLI. Con SUPABASE_ACCESS_TOKEN en .env.local, o con la sesión de `npx supabase login`. */
export const supabase = (e, args, op = {}) =>
  correr('npx', ['--yes', SUPABASE_CLI, ...args], {
    ...op, env: { ...(e.SUPABASE_ACCESS_TOKEN ? { SUPABASE_ACCESS_TOKEN: e.SUPABASE_ACCESS_TOKEN } : {}), ...(op.env ?? {}) },
  });

/** Vercel CLI. Con VERCEL_TOKEN en .env.local, o con la sesión de `npx vercel login`. */
export const vercel = (e, args, op = {}) =>
  correr('npx', ['--yes', VERCEL_CLI, ...args, ...(e.VERCEL_TOKEN ? ['--token', e.VERCEL_TOKEN] : [])], op);

export const urlProyecto = (e) => `https://${e.SUPABASE_PROYECTO}.supabase.co`;

/** Llama a la función `acciones` con la clave interna. */
export async function accion(e, accion, datos = {}) {
  const res = await fetch(`${urlProyecto(e)}/functions/v1/acciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-crm-clave': e.CRM_CLAVE },
    body: JSON.stringify({ accion, ...datos }),
  });
  const j = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  return j;
}

export async function cronometro(nombre, fn, tiempos) {
  const t = Date.now();
  process.stdout.write(`  ${nombre}… `);
  try {
    const r = await fn();
    const s = ((Date.now() - t) / 1000).toFixed(1);
    tiempos.push({ paso: nombre, segundos: Number(s) });
    console.log(`${verde('listo')} ${gris(`${s} s`)}${r && typeof r === 'string' ? gris(` · ${r}`) : ''}`);
    return r;
  } catch (err) {
    console.log(rojo('falló'));
    throw err;
  }
}

export function semaforo(revisiones = []) {
  const icono = { verde: verde('●'), amarillo: amarillo('●'), rojo: rojo('●') };
  for (const r of revisiones) console.log(`  ${icono[r.estado] ?? '○'} ${negrita(r.nombre)} ${gris('·')} ${r.detalle}`);
}
