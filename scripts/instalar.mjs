// ./instalar — deja el CRM funcionando en un proyecto vacío. Se puede correr las veces que quieras:
// lo que ya está, lo deja igual; lo que falta, lo completa.
import { copyFileSync, existsSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import {
  ENV, RAIZ, accion, amarillo, cronometro, gris, guardarEnv, leerEnv, negrita, rojo,
  semaforo, supabase, urlProyecto, vercel, verde,
} from './comun.mjs';

const OBLIGATORIAS = ['NEGOCIO_NOMBRE', 'DUENO_EMAIL', 'SUPABASE_PROYECTO', 'SUPABASE_DB_CLAVE', 'OPENROUTER_API_KEY'];
const SECRETOS = [
  'OPENROUTER_API_KEY', 'CRM_CLAVE', 'ALERTA_CORREO',
  'YCLOUD_API_KEY', 'YCLOUD_NUMERO', 'YCLOUD_WEBHOOK_SECRET',
  'SHOPIFY_TIENDA', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET',
  'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN',
  'MELI_CLIENT_ID', 'MELI_CLIENT_SECRET', 'MELI_REFRESH_TOKEN',
];

const inicio = Date.now();
const tiempos = [];
console.log(negrita('\nCRM E2E · instalación\n'));

// 1. Llaves
if (!existsSync(ENV)) {
  copyFileSync(join(RAIZ, '.env.ejemplo'), ENV);
  console.log(`Creé ${negrita('.env.local')}. Ábrelo, completa lo obligatorio (docs/CUENTAS.md dice dónde sacar cada llave) y corre ./instalar de nuevo.`);
  process.exit(1);
}
let e = leerEnv();
const faltan = OBLIGATORIAS.filter((k) => !e[k]);
if (faltan.length) {
  console.log(rojo(`Faltan en .env.local: ${faltan.join(', ')}`));
  console.log('Dónde sacar cada una: docs/CUENTAS.md');
  process.exit(1);
}
if (!e.CRM_CLAVE) guardarEnv('CRM_CLAVE', randomBytes(24).toString('hex'));
e = leerEnv();

// La llave de la IA se revisa antes: con una llave mala todo se instala, pero la IA no contesta nunca.
const avisos = [];
const llaveIA = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${e.OPENROUTER_API_KEY}` } }).catch(() => null);
if (llaveIA && [401, 403].includes(llaveIA.status)) {
  avisos.push('La llave de OpenRouter no sirve: la IA no va a contestar. Crea una nueva (docs/CUENTAS.md, paso 3), pégala en OPENROUTER_API_KEY y corre ./instalar.');
  console.log(rojo(`  ${avisos.at(-1)}\n  Sigo con el resto.`));
}

try {
  // 2. Sesiones de Supabase y Vercel (token en .env.local o `npx supabase login` / `npx vercel login`)
  await cronometro('Revisar acceso a Supabase y Vercel', () => {
    try { supabase(e, ['projects', 'list', '-o', 'json']); }
    catch { throw new Error('Supabase no te reconoce. Pega SUPABASE_ACCESS_TOKEN en .env.local o corre: npx supabase login'); }
    try { return `Vercel: ${vercel(e, ['whoami']).trim().split('\n').pop()}`; }
    catch { throw new Error('Vercel no te reconoce. Pega VERCEL_TOKEN en .env.local o corre: npx vercel login'); }
  }, tiempos);

  // 3. Base de datos
  await cronometro('Conectar con Supabase', () => {
    supabase(e, ['link', '--project-ref', e.SUPABASE_PROYECTO, '--yes'], { env: { SUPABASE_DB_PASSWORD: e.SUPABASE_DB_CLAVE } });
    return e.SUPABASE_PROYECTO;
  }, tiempos);
  await cronometro('Crear las 13 tablas', () => {
    supabase(e, ['db', 'push', '--remote', '--password', e.SUPABASE_DB_CLAVE, '--yes']);
  }, tiempos);

  // 3. WhatsApp: número y webhook (se crean solos con la llave de YCloud)
  if (e.YCLOUD_API_KEY) {
    await cronometro('Conectar WhatsApp (YCloud)', async () => {
      const h = { 'X-API-Key': e.YCLOUD_API_KEY, 'Content-Type': 'application/json' };
      if (!e.YCLOUD_NUMERO) {
        const r = await fetch('https://api.ycloud.com/v2/whatsapp/phoneNumbers?limit=100', { headers: h }).then((x) => x.json());
        const numeros = (r.items ?? []).map((x) => x.phoneNumber);
        if (numeros.length !== 1) throw new Error(`Tu cuenta de YCloud tiene ${numeros.length} números. Escribe el tuyo en YCLOUD_NUMERO.`);
        guardarEnv('YCLOUD_NUMERO', numeros[0]);
      }
      const url = `${urlProyecto(e)}/functions/v1/whatsapp`;
      const lista = await fetch('https://api.ycloud.com/v2/webhookEndpoints?limit=100', { headers: h }).then((x) => x.json());
      let w = (lista.items ?? []).find((x) => x.url === url);
      if (!w) {
        const res = await fetch('https://api.ycloud.com/v2/webhookEndpoints', {
          method: 'POST', headers: h,
          body: JSON.stringify({ url, description: 'CRM E2E', enabledEvents: ['whatsapp.inbound_message.received', 'whatsapp.message.updated', 'whatsapp.smb.message.echoes'] }),
        });
        w = await res.json();
        if (!res.ok) throw new Error(`YCloud no creó el webhook: ${JSON.stringify(w).slice(0, 200)}`);
      }
      if (w.secret) guardarEnv('YCLOUD_WEBHOOK_SECRET', w.secret);
      else if (String(e.YCLOUD_WEBHOOK_SECRET ?? '').startsWith('prueba_')) throw new Error('YCloud no devolvió el secreto del webhook. Cópialo desde YCloud → Webhooks a YCLOUD_WEBHOOK_SECRET.');
      e = leerEnv();
      return e.YCLOUD_NUMERO;
    }, tiempos);
  } else {
    // Sin YCloud igual dejamos la puerta con candado, para que ./probar pruebe el camino de WhatsApp con números de prueba.
    if (!e.YCLOUD_WEBHOOK_SECRET) guardarEnv('YCLOUD_WEBHOOK_SECRET', `prueba_${randomBytes(16).toString('hex')}`);
    e = leerEnv();
    console.log(amarillo('  WhatsApp: sin YCLOUD_API_KEY, queda en modo prueba (puedes agregarlo después y correr ./instalar).'));
  }

  // 4. Llaves del motor (nunca quedan en el código)
  await cronometro('Guardar las llaves en Supabase', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'crm-'));
    const archivo = join(carpeta, 'secretos.env');
    const lineas = SECRETOS.filter((k) => e[k]).map((k) => `${k}=${e[k]}`);
    if (!e.ALERTA_CORREO) lineas.push(`ALERTA_CORREO=${e.DUENO_EMAIL}`);
    writeFileSync(archivo, lineas.join('\n') + '\n', { mode: 0o600 });
    try { supabase(e, ['secrets', 'set', '--env-file', archivo, '--yes']); }
    finally { rmSync(carpeta, { recursive: true, force: true }); }
    return `${lineas.length} llaves`;
  }, tiempos);

  // 5. Motor
  await cronometro('Subir el motor (8 funciones)', () => {
    supabase(e, ['functions', 'deploy', '--use-api', '--no-verify-jwt', '--jobs', '4', '--yes']);
  }, tiempos);

  // 6. Datos del negocio, dueño y reloj
  const dueno = await cronometro('Configurar el negocio y tu acceso', async () => {
    let r;
    for (let i = 0; i < 6; i++) { // la función recién subida puede tardar unos segundos en responder
      r = await accion(e, 'preparar_reloj');
      if (r.ok) break;
      await new Promise((ok) => setTimeout(ok, 5000));
    }
    if (!r?.ok) throw new Error(`El motor no responde: ${r?.error ?? 'sin respuesta'}`);
    const c = await accion(e, 'configurar', {
      negocio: {
        nombre: e.NEGOCIO_NOMBRE, tienda_url: e.TIENDA_URL, dueno_email: e.DUENO_EMAIL,
        alerta_correo: e.ALERTA_CORREO || e.DUENO_EMAIL, numero_prueba: e.NUMERO_PRUEBA, codigo_pais: e.CODIGO_PAIS,
      },
    });
    if (!c.ok) throw new Error(c.error);
    const d = await accion(e, 'crear_dueno', { email: e.DUENO_EMAIL, nombre: e.NEGOCIO_NOMBRE });
    if (!d.ok) throw new Error(d.error);
    return d;
  }, tiempos);

  // 7. Shopify
  if (e.SHOPIFY_TIENDA && e.SHOPIFY_CLIENT_ID && e.SHOPIFY_CLIENT_SECRET) {
    await cronometro('Conectar Shopify', async () => {
      const r = await accion(e, 'conectar_shopify');
      if (!r.ok) throw new Error(r.error ?? JSON.stringify(r.temas));
      return `${r.temas.length} avisos`;
    }, tiempos);
    await cronometro('Traer pedidos de los últimos 90 días', async () => {
      const r = await accion(e, 'importar_shopify', { dias: 90 });
      if (!r.ok) throw new Error(r.error);
      return `${r.pedidos} pedidos`;
    }, tiempos);
  } else console.log(amarillo('  Shopify: faltan SHOPIFY_TIENDA / CLIENT_ID / CLIENT_SECRET, lo saltamos.'));

  if (e.YCLOUD_API_KEY) {
    await cronometro('Traer plantillas de WhatsApp', async () => {
      const r = await accion(e, 'sincronizar_plantillas');
      if (!r.ok) throw new Error(r.error);
      return `${r.total} plantillas`;
    }, tiempos);
  }

  // 8. Pantallas
  const pantallas = await cronometro('Publicar las pantallas (Vercel)', () => {
    const llaves = JSON.parse(supabase(e, ['projects', 'api-keys', `--remote=${e.SUPABASE_PROYECTO}`, '-o', 'json']));
    const lista = Array.isArray(llaves) ? llaves : (llaves.keys ?? llaves.items ?? []);
    const publica = lista.find((k) => k.type === 'publishable') ?? lista.find((k) => k.name === 'anon');
    if (!publica?.api_key) throw new Error('No encontré la llave pública del proyecto.');
    writeFileSync(join(RAIZ, 'pantallas', 'config.js'),
      `// Lo generó ./instalar. Esta llave es pública: solo deja entrar a quien está en tu equipo.\nwindow.CRM_CONFIG = ${JSON.stringify({ url: urlProyecto(e), anon: publica.api_key })};\n`);
    const nombre = `crm-${e.NEGOCIO_NOMBRE}`.toLowerCase().normalize('NFD').replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const salida = vercel(e, ['deploy', 'pantallas', '--prod', '--yes', '--project', nombre, '--create-if-missing']);
    const url = salida.match(/https:\/\/[^\s]+\.vercel\.app/g)?.pop();
    if (url) guardarEnv('PANTALLAS_URL', url);
    return url ?? 'publicado';
  }, tiempos);

  // 9. Salud (antes, una vuelta del reloj para que no salga "nunca ha corrido" recién instalado)
  await fetch(`${urlProyecto(e)}/functions/v1/reloj`, { method: 'POST', headers: { 'x-crm-clave': e.CRM_CLAVE } }).catch(() => null);
  const salud = await accion(e, 'revisar_salud');
  const minutos = ((Date.now() - inicio) / 60000).toFixed(1);
  writeFileSync(join(RAIZ, '.instalacion.json'), JSON.stringify({ fecha: new Date().toISOString(), minutos: Number(minutos), pasos: tiempos }, null, 2));

  console.log(negrita(`\n✓ CRM instalado en ${minutos} min\n`));
  console.log(`  Pantallas:   ${negrita(pantallas ?? '-')}`);
  console.log(`  Entras con:  ${e.DUENO_EMAIL}`);
  if (dueno?.clave_temporal) console.log(`  Clave:       ${negrita(dueno.clave_temporal)}  ${gris('(se muestra una sola vez; cámbiala en Ajustes)')}`);
  else console.log(`  Clave:       ${gris('la que ya tenías')}`);
  console.log(`  WhatsApp:    ${e.YCLOUD_API_KEY ? verde('conectado') : amarillo('pendiente')}   Shopify: ${e.SHOPIFY_CLIENT_ID ? verde('conectado') : amarillo('pendiente')}   Correo: ${e.GMAIL_REFRESH_TOKEN ? verde('conectado') : gris('apagado')}`);
  console.log(`  Chat web:    pega en tu tema de Shopify ${gris('(theme.liquid, antes de </body>)')}:`);
  console.log(gris(`    <script src="${pantallas}/widget.js" data-endpoint="${urlProyecto(e)}/functions/v1/chat-web" data-titulo="Escríbenos" defer></script>`));
  console.log('\n  Salud:');
  semaforo(salud?.salud?.revisiones);
  for (const a of avisos) console.log(rojo(`\n  Falta: ${a}`));
  console.log(`\n  Siguiente: ${negrita('./probar')}\n`);
} catch (err) {
  console.log(rojo(`\n${err.message}\n`));
  console.log('Corrige lo de arriba y corre ./instalar de nuevo: no se rompe nada por repetirlo.');
  console.log(gris('Si no sabes qué hacer, pregúntale a Claude con el error tal cual.'));
  process.exit(1);
}
