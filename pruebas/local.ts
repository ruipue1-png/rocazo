// Prueba local del motor completo, sin cuentas reales. Solo para quien mantiene la plantilla.
// Base de datos y API reales (Postgres + PostgREST); WhatsApp, Shopify, OpenRouter y el login, simulados.
// Cómo correrla: pruebas/LEEME.md
// deno-lint-ignore-file no-explicit-any
import postgres from 'npm:postgres@3.4.5';

const PG_URL = Deno.env.get('PRUEBA_PG_URL') ?? 'postgres://postgres@127.0.0.1:54329/postgres';
const REST_URL = Deno.env.get('PRUEBA_REST_URL') ?? 'http://127.0.0.1:54330';
const JWT_SECRETO = Deno.env.get('PRUEBA_JWT_SECRETO') ?? 'clave-local-de-pruebas-de-32-caracteres-o-mas';
const SUPA = 'http://supabase.prueba';
const sql = postgres(PG_URL, { onnotice: () => {} });

// ---------- JWT para la API local ----------
const b64url = (s: string | Uint8Array) => btoa(typeof s === 'string' ? s : String.fromCharCode(...s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function jwt(payload: Record<string, unknown>) {
  const cab = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const cuerpo = b64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 3600 }));
  const llave = await crypto.subtle.importKey('raw', new TextEncoder().encode(JWT_SECRETO), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const firma = new Uint8Array(await crypto.subtle.sign('HMAC', llave, new TextEncoder().encode(`${cab}.${cuerpo}`)));
  return `${cab}.${cuerpo}.${b64url(firma)}`;
}
const leerJwt = (t: string) => JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));

// ---------- Variables que verían las funciones ----------
const ENV: Record<string, string> = {
  SUPABASE_URL: SUPA,
  SUPABASE_SERVICE_ROLE_KEY: await jwt({ role: 'service_role' }),
  CRM_CLAVE: 'clave-interna-prueba',
  OPENROUTER_API_KEY: 'sk-or-prueba',
  YCLOUD_API_KEY: 'ycloud-prueba',
  YCLOUD_NUMERO: '+56911111111',
  YCLOUD_WEBHOOK_SECRET: 'whsec_prueba',
  SHOPIFY_TIENDA: 'tienda-prueba.myshopify.com',
  SHOPIFY_CLIENT_ID: 'id-prueba',
  SHOPIFY_CLIENT_SECRET: 'shpss_prueba',
};
for (const [k, v] of Object.entries(ENV)) Deno.env.set(k, v);

// ---------- Servicios externos simulados ----------
const enviados: any[] = [];
let modoIA: 'normal' | 'sin_saldo' | 'mudo' | 'derivar' = 'normal';
let llamadasIA = 0;
const fetchReal = globalThis.fetch;

function respuesta(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function iaSimulada(body: any) {
  llamadasIA++;
  if (modoIA === 'sin_saldo') return respuesta({ error: { message: 'Insufficient credits', metadata: { limit_source: 'openrouter_credits' } } }, 402);
  const ultimo = body.messages[body.messages.length - 1];
  const uso = { prompt_tokens: 1800, completion_tokens: 60, cost: 0.00021, prompt_tokens_details: { cached_tokens: 1500 } };
  const herramienta = (name: string, args: unknown) => respuesta({
    model: body.model, usage: uso,
    choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: `call_${llamadasIA}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }],
  });
  const texto = (content: string) => respuesta({ model: body.model, usage: uso, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });
  if (modoIA === 'mudo') return texto('');
  if (ultimo.role === 'user' && body.tools) {
    return modoIA === 'derivar'
      ? herramienta('derivar_a_humano', { motivo: 'el cliente reclama por un pedido' })
      : herramienta('buscar_producto', { consulta: 'crema hidratante' });
  }
  if (ultimo.role === 'tool' && ultimo.name === 'buscar_producto') {
    const r = JSON.parse(ultimo.content);
    const v = r.productos?.[0]?.variantes?.[0];
    return herramienta('armar_carrito', { items: [{ variante_id: v.variante_id, cantidad: 1 }] });
  }
  if (ultimo.role === 'tool' && ultimo.name === 'armar_carrito') {
    return texto(`Te recomiendo la **Crema Aurora** a $12.990. Aquí la dejas lista: ${JSON.parse(ultimo.content).link}`);
  }
  return texto('Una persona del equipo te responde en un rato.');
}

async function authSimulado(url: URL, init: RequestInit) {
  if (url.pathname === '/auth/v1/user') {
    const token = new Headers(init.headers).get('authorization')?.replace('Bearer ', '') ?? '';
    try {
      const p = leerJwt(token);
      if (p.role !== 'authenticated') throw 0;
      return respuesta({ id: p.sub, email: p.email, aud: 'authenticated', role: 'authenticated' });
    } catch { return respuesta({ code: 401, msg: 'invalid JWT' }, 401); }
  }
  if (url.pathname === '/auth/v1/admin/users' && init.method === 'POST') {
    const b = JSON.parse(String(init.body));
    const ya = await sql`select id from auth.users where email = ${b.email}`;
    if (ya.length) return respuesta({ code: 422, error_code: 'email_exists', msg: 'A user with this email address has already been registered' }, 422);
    const [u] = await sql`insert into auth.users (email, encrypted_password) values (${b.email}, ${b.password}) returning id, email`;
    return respuesta({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated' });
  }
  return respuesta({ msg: 'no simulado' }, 404);
}

function shopifySimulado(url: URL, init: RequestInit) {
  if (url.pathname === '/admin/oauth/access_token') return respuesta({ access_token: 'shpat_prueba', scope: 'read_orders', expires_in: 86399 });
  const q = JSON.parse(String(init.body)).query as string;
  if (q.includes('products(')) {
    return respuesta({ data: { products: { nodes: [{
      title: 'Crema Aurora', handle: 'crema-aurora', onlineStoreUrl: 'https://tienda.prueba/products/crema-aurora',
      description: 'Crema hidratante de día con caléndula.', status: 'ACTIVE', totalInventory: 14, tracksInventory: true,
      variants: { nodes: [{ legacyResourceId: '44001', title: '50 ml', price: '12990.0', compareAtPrice: null, availableForSale: true, inventoryQuantity: 14 }] },
    }] } } });
  }
  if (q.includes('webhookSubscriptionCreate')) return respuesta({ data: { webhookSubscriptionCreate: { webhookSubscription: { id: 'gid://shopify/WebhookSubscription/1' }, userErrors: [] } } });
  if (q.includes('orders(')) {
    return respuesta({ data: { orders: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{
      legacyResourceId: '5001', name: '#1001', createdAt: new Date(Date.now() - 20 * 86400000).toISOString(), cancelledAt: null,
      email: 'antigua@cliente.cl', phone: '+56933333333', checkoutToken: null, displayFinancialStatus: 'PAID', displayFulfillmentStatus: 'FULFILLED',
      totalPriceSet: { shopMoney: { amount: '25980.0', currencyCode: 'CLP' } },
      customer: { legacyResourceId: '7001', firstName: 'Antonia', lastName: 'Rojas', email: 'antigua@cliente.cl', phone: '+56933333333' },
      shippingAddress: null, lineItems: { nodes: [{ title: 'Crema Aurora', quantity: 2, variant: { legacyResourceId: '44001' } }] },
      fulfillments: [{ createdAt: new Date().toISOString(), trackingInfo: [{ url: 'https://courier.prueba/123' }] }],
    }] } } });
  }
  return respuesta({ errors: [{ message: 'consulta no simulada' }] }, 400);
}

// Gmail: la bandeja entrega lo que haya en `gmailNuevos`; lo enviado queda en `correosEnviados`.
let gmailNuevos: string[] = [];
const correosEnviados: any[] = [];
const correoDe = (id: string) => {
  if (id === 'g-noti') return { from: 'Tienda <noreply@avisos.cl>', labels: ['INBOX', 'CATEGORY_UPDATES'], texto: 'Tu pedido fue enviado' };
  return { from: `Carla Pérez <${id}@cliente.cl>`, labels: ['INBOX', 'UNREAD'], texto: '¿Tienen crema hidratante?\n\nEl lun, 1 dic 2026 escribió:\n> mensaje anterior' };
};
function gmailSimulado(url: URL, init: RequestInit) {
  const ruta = url.pathname.replace('/gmail/v1/users/me', '');
  if (ruta === '/profile') return respuesta({ emailAddress: 'soporte@tienda.prueba', historyId: '100' });
  if (ruta === '/history') {
    const ids = gmailNuevos.splice(0);
    return respuesta({ historyId: String(100 + correosEnviados.length + ids.length), history: ids.length ? [{ messagesAdded: ids.map((id) => ({ message: { id } })) }] : [] });
  }
  if (ruta === '/messages/send') {
    const b = JSON.parse(String(init.body));
    correosEnviados.push({ ...b, crudo: new TextDecoder().decode(Uint8Array.from(atob(b.raw.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))) });
    return respuesta({ id: `enviado-${correosEnviados.length}`, threadId: b.threadId });
  }
  const id = ruta.split('/')[2];
  const m = correoDe(id);
  return respuesta({
    id, threadId: `hilo-${id}`, labelIds: m.labels,
    payload: { mimeType: 'multipart/alternative', headers: [
      { name: 'From', value: m.from }, { name: 'Subject', value: 'Consulta por crema' }, { name: 'Message-ID', value: `<${id}@mail.cliente.cl>` },
    ], parts: [{ mimeType: 'text/plain', filename: '', body: { data: b64url(new TextEncoder().encode(m.texto)) } }] },
  });
}

// Mercado Libre: preguntas en `meliPreguntas`; respuestas en `meliRespuestas`.
let meliPreguntas: any[] = [];
const meliRespuestas: any[] = [];
function meliSimulado(url: URL, init: RequestInit) {
  if (url.pathname === '/oauth/token') return respuesta({ access_token: 'APP_USR-prueba', user_id: 999, refresh_token: 'TG-rotado', expires_in: 21600 });
  if (url.pathname === '/questions/search') return respuesta({ questions: meliPreguntas });
  if (url.pathname.startsWith('/items/')) return respuesta({ title: 'Crema Aurora 50 ml', price: 12990, available_quantity: 14, permalink: 'https://articulo.mercadolibre.cl/MLC-1' });
  if (url.pathname === '/answers') { meliRespuestas.push(JSON.parse(String(init.body))); return respuesta({ id: meliRespuestas.length, status: 'ANSWERED' }); }
  return respuesta({ message: 'no simulado' }, 404);
}

globalThis.fetch = (async (entrada: string | URL | Request, init: RequestInit = {}) => {
  const req = entrada instanceof Request ? entrada : null;
  const url = new URL(req ? req.url : String(entrada));
  if (req) init = { method: req.method, headers: req.headers, body: req.body ? await req.text() : undefined, ...init };
  if (url.origin === SUPA && url.pathname.startsWith('/rest/v1')) {
    return fetchReal(`${REST_URL}${url.pathname.replace('/rest/v1', '')}${url.search}`, init);
  }
  if (url.origin === SUPA && url.pathname.startsWith('/auth/v1')) return authSimulado(url, init);
  if (url.host === 'api.ycloud.com') {
    if (url.pathname.endsWith('/sendDirectly')) {
      const b = JSON.parse(String(init.body));
      enviados.push(b);
      if (b.to === '+56999999999') return respuesta({ error: { message: 'Recipient not on WhatsApp' } }, 400);
      return respuesta({ id: `ycl_${enviados.length}`, wamid: `wamid.${enviados.length}`, status: 'accepted' });
    }
    if (url.pathname.endsWith('/whatsapp/templates')) {
      return respuesta({ items: [
        { name: 'carrito_abandonado', language: 'es', category: 'MARKETING', status: 'APPROVED', components: [{ type: 'BODY', text: 'Hola {{1}}, dejaste algo en tu carrito: {{2}}' }] },
        { name: 'recompra', language: 'es', category: 'MARKETING', status: 'APPROVED', components: [{ type: 'BODY', text: '{{1}}, ¿cómo va tu {{2}}?' }] },
        { name: 'bienvenida', language: 'es', category: 'MARKETING', status: 'PENDING', components: [{ type: 'BODY', text: 'Bienvenida {{1}}' }] },
      ] });
    }
    if (url.pathname.endsWith('/balance')) return respuesta({ amount: 20, currency: 'USD' });
  }
  if (url.host === 'openrouter.ai') {
    if (url.pathname.endsWith('/credits')) return respuesta({ data: { total_credits: 25, total_usage: 3.5 } });
    if (url.pathname.endsWith('/key')) return respuesta({ data: { label: 'crm', limit: 2, limit_remaining: 1.25, usage: 0.75 } });
    return iaSimulada(JSON.parse(String(init.body)));
  }
  if (url.host === ENV.SHOPIFY_TIENDA) return shopifySimulado(url, init);
  if (url.host === 'oauth2.googleapis.com') return respuesta({ access_token: 'ya29.prueba', expires_in: 3599 });
  if (url.host === 'gmail.googleapis.com') return gmailSimulado(url, init);
  if (url.host === 'api.mercadolibre.com') return meliSimulado(url, init);
  throw new Error(`fetch no simulado: ${url}`);
}) as typeof fetch;

// ---------- Capturar las funciones sin levantar servidores ----------
const pendientes: Promise<unknown>[] = [];
(globalThis as any).EdgeRuntime = { waitUntil: (p: Promise<unknown>) => pendientes.push(p) };
const funciones: Record<string, (r: Request) => Promise<Response>> = {};
let cargando = '';
Object.defineProperty(Deno, 'serve', { value: (h: any) => { funciones[cargando] = h; return { finished: Promise.resolve(), shutdown() {} }; } });
for (const nombre of ['whatsapp', 'shopify', 'reloj', 'acciones', 'chat-web', 'salud', 'correo', 'meli']) {
  cargando = nombre;
  await import(`../supabase/functions/${nombre}/index.ts`);
}
async function terminarPendientes() {
  while (pendientes.length) await Promise.allSettled(pendientes.splice(0));
}

// ---------- Ayudantes ----------
async function llamar(fn: string, body: unknown, headers: Record<string, string> = {}, metodo = 'POST') {
  const res = await funciones[fn](new Request(`${SUPA}/functions/v1/${fn}`, {
    method: metodo, headers: { 'Content-Type': 'application/json', ...headers }, body: metodo === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json().catch(() => null) };
}
const interno = { 'x-crm-clave': ENV.CRM_CLAVE };
const accion = (a: string, d: Record<string, unknown> = {}) => llamar('acciones', { accion: a, ...d }, interno);

async function hmacHex(secreto: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto))), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmacB64(secreto: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto)))));
}
async function whatsapp(evento: any, firmaMala = false) {
  const cuerpo = JSON.stringify(evento);
  const t = Math.floor(Date.now() / 1000);
  const s = firmaMala ? 'mala' : await hmacHex(ENV.YCLOUD_WEBHOOK_SECRET, `${t}.${cuerpo}`);
  return await llamar('whatsapp', cuerpo, { 'YCloud-Signature': `t=${t},s=${s}` });
}
const entrante = (de: string, texto: string, id = crypto.randomUUID()) => ({
  type: 'whatsapp.inbound_message.received',
  whatsappInboundMessage: { id, wamid: `wamid.in.${id}`, from: de.replace('+', ''), to: '56911111111', type: 'text', text: { body: texto }, customerProfile: { name: 'Camila Soto' } },
});
async function shopify(tema: string, datos: unknown) {
  const cuerpo = JSON.stringify(datos);
  return await llamar('shopify', cuerpo, { 'X-Shopify-Hmac-Sha256': await hmacB64(ENV.SHOPIFY_CLIENT_SECRET, cuerpo), 'X-Shopify-Topic': tema });
}
const reloj = () => llamar('reloj', {}, interno);

let fallas = 0;
async function prueba(nombre: string, fn: () => Promise<void>) {
  const t = Date.now();
  try { await fn(); console.log(`  ✓ ${nombre} (${Date.now() - t} ms)`); }
  catch (e: any) { fallas++; console.log(`  ✗ ${nombre}\n      ${e.message}`); }
}
function igual(real: unknown, esperado: unknown, que: string) {
  if (JSON.stringify(real) !== JSON.stringify(esperado)) throw new Error(`${que}: esperaba ${JSON.stringify(esperado)}, llegó ${JSON.stringify(real)}`);
}
function ok(cond: unknown, que: string) { if (!cond) throw new Error(que); }

// ============================================================
console.log('\nCRM E2E · prueba local\n');
await sql`truncate contactos, conversaciones, mensajes, pedidos, carritos, flujo_ejecuciones, registro_ia, eventos_sistema, plantillas, equipo cascade`;
await sql`delete from auth.users`;
await sql`delete from vault.secrets`;
await sql`update flujos set activo = false, solo_en_horario = false`;
await sql`update negocio set ia_activa = true, modo_prueba = false, numero_prueba = null, tienda_url = 'https://tienda.prueba', salud = '{}', latidos = '{}'`;

await prueba('Instalador: reloj, negocio y dueño', async () => {
  igual((await accion('preparar_reloj')).json, { ok: true }, 'preparar_reloj');
  igual((await accion('configurar', { negocio: { nombre: 'Tienda Aurora', numero_prueba: '+56977777777' } })).json.ok, true, 'configurar');
  const d = (await accion('crear_dueno', { email: 'dueno@aurora.cl', nombre: 'Dueña' })).json;
  ok(d.ok && d.clave_temporal?.length === 14, `crear_dueno: ${JSON.stringify(d)}`);
  const d2 = (await accion('crear_dueno', { email: 'dueno@aurora.cl' })).json;
  igual(d2.ya_existia, true, 'crear_dueno repetido');
  const [e] = await sql`select rol, user_id is not null as vinculado from equipo where email = 'dueno@aurora.cl'`;
  igual(e, { rol: 'dueno', vinculado: true }, 'equipo');
});

await prueba('Sin clave interna ni sesión: 401', async () => {
  igual((await llamar('acciones', { accion: 'revisar_salud' })).status, 401, 'acciones');
  igual((await llamar('reloj', {})).status, 401, 'reloj');
});

await prueba('Plantillas desde YCloud', async () => {
  igual((await accion('sincronizar_plantillas')).json, { ok: true, total: 3 }, 'sincronizar');
  const [p] = await sql`select variables, cuerpo from plantillas where nombre = 'carrito_abandonado'`;
  igual(p.variables, 2, 'variables');
});

let convId = '';
await prueba('WhatsApp: entra, la IA busca producto, arma carrito y responde', async () => {
  enviados.length = 0;
  const r = await whatsapp(entrante('+56922222222', 'Hola, busco una crema hidratante'));
  igual(r.status, 200, 'webhook');
  await terminarPendientes();
  const [c] = await sql`select id, nombre, telefono from contactos where telefono = '+56922222222'`;
  igual(c.nombre, 'Camila Soto', 'nombre del perfil');
  const msgs = await sql`select m.direccion, m.autor, m.texto, m.estado_envio, m.conversacion_id from mensajes m join conversaciones v on v.id = m.conversacion_id where v.contacto_id = ${c.id} order by m.creado`;
  convId = msgs[0].conversacion_id;
  igual(msgs.map((m: any) => `${m.direccion}/${m.autor}/${m.estado_envio}`), ['entra/cliente/null', 'sale/ia/enviado'], 'mensajes');
  ok(msgs[1].texto.includes('*Crema Aurora*') && msgs[1].texto.includes('/cart/44001:1'), `respuesta: ${msgs[1].texto}`);
  igual(enviados[0]?.to, '+56922222222', 'destino YCloud');
  const [reg] = await sql`select resultado, llamadas, herramientas, costo_usd::float from registro_ia where conversacion_id = ${convId}`;
  igual([reg.resultado, reg.llamadas, reg.herramientas], ['respondio', 3, ['buscar_producto', 'armar_carrito']], 'registro_ia');
});

await prueba('WhatsApp: webhook repetido no duplica', async () => {
  const id = crypto.randomUUID();
  await whatsapp(entrante('+56922222222', 'gracias', id));
  const r = await whatsapp(entrante('+56922222222', 'gracias', id));
  igual(r.json.repetido, true, 'repetido');
  await terminarPendientes();
});

await prueba('WhatsApp: ráfaga de 3 mensajes → una sola respuesta', async () => {
  const antes = enviados.length;
  await whatsapp(entrante('+56944444444', 'hola'));
  await whatsapp(entrante('+56944444444', 'quiero saber'));
  await whatsapp(entrante('+56944444444', 'precio de la crema'));
  await terminarPendientes();
  igual(enviados.length - antes, 1, 'respuestas enviadas');
});

await prueba('WhatsApp: mensajes a otro número de la cuenta se ignoran', async () => {
  const ev = entrante('+56922222299', 'hola');
  ev.whatsappInboundMessage.to = '56900011122';
  const r = await whatsapp(ev);
  igual(r.json.ignorado, 'otro número de la cuenta', 'ignorado');
  igual((await sql`select count(*)::int n from contactos where telefono = '+56922222299'`)[0].n, 0, 'sin contacto');
});

await prueba('WhatsApp: firma falsa → 401', async () => {
  igual((await whatsapp(entrante('+56922222222', 'x'), true)).status, 401, 'status');
});

await prueba('WhatsApp: estado "entregado" y "fallido" se reflejan', async () => {
  const [m] = await sql`select id_externo from mensajes where conversacion_id = ${convId} and direccion = 'sale' limit 1`;
  await whatsapp({ type: 'whatsapp.message.updated', whatsappMessage: { wamid: m.id_externo, status: 'delivered' } });
  igual((await sql`select estado_envio from mensajes where id_externo = ${m.id_externo}`)[0].estado_envio, 'entregado', 'entregado');
  await whatsapp({ type: 'whatsapp.message.updated', whatsappMessage: { wamid: m.id_externo, status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }] } });
  const [f] = await sql`select estado_envio, error from mensajes where id_externo = ${m.id_externo}`;
  igual([f.estado_envio, f.error], ['fallido', '131026 · Message undeliverable'], 'fallido');
});

await prueba('WhatsApp: si respondes desde el teléfono, la IA se calla', async () => {
  await whatsapp({ type: 'whatsapp.smb.message.echoes', whatsappMessage: { wamid: 'wamid.eco.1', from: '56911111111', to: '56922222222', text: { body: 'Hola Camila, soy Ana' } } });
  const [v] = await sql`select estado, ia_activa from conversaciones where id = ${convId}`;
  igual([v.estado, v.ia_activa], ['humano', false], 'conversación');
  const antes = enviados.length;
  await whatsapp(entrante('+56922222222', 'ok gracias Ana'));
  await terminarPendientes();
  igual(enviados.length, antes, 'la IA no respondió');
});

await prueba('WhatsApp: "BAJA" saca de todo y confirma', async () => {
  await whatsapp(entrante('+56955555555', 'BAJA'));
  await terminarPendientes();
  const [c] = await sql`select baja from contactos where telefono = '+56955555555'`;
  igual(c.baja, true, 'baja');
  ok(enviados[enviados.length - 1].text.body.includes('no te volveremos a escribir'), 'confirmación');
});

await prueba('IA sin saldo → pasa a una persona y avisa', async () => {
  modoIA = 'sin_saldo';
  await whatsapp(entrante('+56966666666', 'hola?'));
  await terminarPendientes();
  modoIA = 'normal';
  const [v] = await sql`select v.estado from conversaciones v join contactos c on c.id = v.contacto_id where c.telefono = '+56966666666'`;
  igual(v.estado, 'humano', 'estado');
  const [a] = await sql`select count(*)::int n from eventos_sistema where origen = 'openrouter_sin_saldo'`;
  igual(a.n, 1, 'alerta');
});

await prueba('IA muda → pasa a una persona (nadie queda sin respuesta)', async () => {
  modoIA = 'mudo';
  await whatsapp(entrante('+56966666601', 'hola'));
  await terminarPendientes();
  modoIA = 'normal';
  const [r] = await sql`select resultado from registro_ia order by creado desc limit 1`;
  igual(r.resultado, 'mudo', 'registro');
  const [v] = await sql`select v.estado from conversaciones v join contactos c on c.id = v.contacto_id where c.telefono = '+56966666601'`;
  igual(v.estado, 'humano', 'estado');
});

await prueba('IA deriva → avisa al cliente y apaga la IA', async () => {
  modoIA = 'derivar';
  await whatsapp(entrante('+56966666602', 'mi pedido llegó roto!!'));
  await terminarPendientes();
  modoIA = 'normal';
  const [v] = await sql`select v.estado, v.ia_activa from conversaciones v join contactos c on c.id = v.contacto_id where c.telefono = '+56966666602'`;
  igual([v.estado, v.ia_activa], ['humano', false], 'estado');
  igual((await sql`select resultado from registro_ia order by creado desc limit 1`)[0].resultado, 'derivo', 'registro');
});

await prueba('Shopify: firma falsa → 401', async () => {
  igual((await llamar('shopify', '{}', { 'X-Shopify-Hmac-Sha256': 'falsa', 'X-Shopify-Topic': 'orders/create' })).status, 401, 'status');
});

await prueba('Carrito abandonado: 60 min → flujo → plantilla con nombre y link', async () => {
  await sql`update flujos set activo = true where clave in ('carrito', 'postventa', 'recompra')`;
  await shopify('checkouts/create', {
    id: 881, token: 'tok-881', email: 'pia@cliente.cl', phone: '+56987654321', updated_at: new Date(Date.now() - 2 * 3600000).toISOString(),
    total_price: '12990.00', currency: 'CLP', line_items: [{ title: 'Crema Aurora', quantity: 1, variant_id: 44001 }],
    customer: { id: 991, first_name: 'Pía', phone: '+56987654321' },
  });
  const antes = enviados.length;
  await reloj();
  const nuevos = enviados.slice(antes);
  igual(nuevos.length, 1, 'plantillas enviadas');
  igual(nuevos[0].template.name, 'carrito_abandonado', 'plantilla');
  igual(nuevos[0].template.components[0].parameters.map((p: any) => p.text), ['Pía', 'https://tienda.prueba/cart/44001:1'], 'variables');
  const [ej] = await sql`select estado, paso_actual, proximo_en > now() + interval '22 hours' as espera from flujo_ejecuciones e join flujos f on f.id = e.flujo_id where f.clave = 'carrito'`;
  igual([ej.estado, ej.paso_actual, ej.espera], ['activa', 2, true], 'ejecución');
  await reloj();
  igual(enviados.length - antes, 1, 'no se repite');
});

await prueba('Compra: pedido recupera el carrito y saca del flujo', async () => {
  await shopify('orders/create', {
    id: 7001, name: '#1002', email: 'pia@cliente.cl', phone: '+56987654321', created_at: new Date().toISOString(), checkout_token: 'tok-881',
    total_price: '12990', currency: 'CLP', financial_status: 'paid', fulfillment_status: null,
    line_items: [{ title: 'Crema Aurora', quantity: 1, variant_id: 44001 }], customer: { id: 991, first_name: 'Pía', last_name: 'Muñoz' },
  });
  const [k] = await sql`select recuperado from carritos where shopify_checkout_id = 'tok-881'`;
  igual(k.recuperado, true, 'carrito recuperado');
  const [c] = await sql`select n_pedidos, total_compras::int from contactos where telefono = '+56987654321'`;
  igual([c.n_pedidos, c.total_compras], [1, 12990], 'ficha');
  await sql`update flujo_ejecuciones set proximo_en = now()`;
  await reloj();
  const [ej] = await sql`select e.estado from flujo_ejecuciones e join flujos f on f.id = e.flujo_id where f.clave = 'carrito'`;
  igual(ej.estado, 'salio', 'salió del flujo');
});

await prueba('Despacho: entra a postventa y recompra (una sola vez)', async () => {
  const pedido = {
    id: 7001, name: '#1002', phone: '+56987654321', created_at: new Date().toISOString(), total_price: '12990', currency: 'CLP',
    financial_status: 'paid', fulfillment_status: 'fulfilled', fulfillments: [{ tracking_url: 'https://courier.prueba/9' }],
    line_items: [{ title: 'Crema Aurora', quantity: 1 }], customer: { id: 991 },
  };
  await shopify('orders/updated', pedido);
  await shopify('orders/updated', pedido);
  const filas = await sql`select f.clave from flujo_ejecuciones e join flujos f on f.id = e.flujo_id where e.ciclo = 'pedido-7001' order by f.clave`;
  igual(filas.map((x: any) => x.clave), ['postventa', 'recompra'], 'flujos');
  const [p] = await sql`select seguimiento_url, entregado_en is not null as entregado from pedidos where shopify_id = '7001'`;
  igual([p.seguimiento_url, p.entregado], ['https://courier.prueba/9', true], 'pedido');
});

await prueba('Bienvenida: quien compra como invitado no la recibe', async () => {
  await sql`update flujos set activo = true where clave = 'bienvenida'`;
  await shopify('customers/create', { id: 992, first_name: 'Tomás', phone: '+56912340000', email: 'tomas@cliente.cl', orders_count: 0 });
  await shopify('orders/create', {
    id: 7002, name: '#1003', phone: '+56912340000', created_at: new Date().toISOString(), total_price: '9990', currency: 'CLP',
    financial_status: 'paid', line_items: [{ title: 'Jabón', quantity: 1 }], customer: { id: 992 },
  });
  const antes = enviados.length;
  await sql`update flujo_ejecuciones set proximo_en = now() where ciclo = 'bienvenida'`;
  await reloj();
  await sql`update flujo_ejecuciones set proximo_en = now() where ciclo = 'bienvenida'`;
  await reloj();
  igual(enviados.length - antes, 0, 'no se envió bienvenida');
  const [ej] = await sql`select estado from flujo_ejecuciones where ciclo = 'bienvenida'`;
  ok(['salio', 'terminada'].includes(ej.estado), `estado ${ej.estado}`);
  await sql`update flujos set activo = false where clave = 'bienvenida'`;
});

await prueba('Recompra: plantilla no aprobada → reintenta y queda en error al 3er intento', async () => {
  await sql`update plantillas set estado = 'PENDING' where nombre = 'recompra'`;
  const [ej] = await sql`select e.id from flujo_ejecuciones e join flujos f on f.id = e.flujo_id where f.clave = 'recompra'`;
  await sql`update flujo_ejecuciones set paso_actual = 2, proximo_en = now() where id = ${ej.id}`;
  for (let i = 0; i < 3; i++) { await reloj(); await sql`update flujo_ejecuciones set proximo_en = now() where id = ${ej.id}`; }
  const [r] = await sql`select estado, intentos, error from flujo_ejecuciones where id = ${ej.id}`;
  igual([r.estado, r.intentos], ['error', 3], 'ejecución');
  ok(String(r.error).includes('plantilla_no_aprobada'), r.error);
  await sql`update plantillas set estado = 'APPROVED' where nombre = 'recompra'`;
});

await prueba('Probar flujo con mi número: 1 día = 5 segundos', async () => {
  const [f] = await sql`select id from flujos where clave = 'recompra'`;
  const r = (await accion('probar_flujo', { flujo_id: f.id })).json;
  ok(r.ok, JSON.stringify(r));
  await reloj();
  const [ej] = await sql`select paso_actual, extract(epoch from proximo_en - now())::int s from flujo_ejecuciones e join contactos c on c.id = e.contacto_id where c.telefono = '+56977777777'`;
  ok(ej.paso_actual === 1 && ej.s <= 24 * 5 + 5, `espera de 24 días debería ser ~2 min: ${JSON.stringify(ej)}`);
});

await prueba('Modo prueba: los flujos solo le escriben a tu número', async () => {
  await sql`update negocio set modo_prueba = true`;
  const [c] = await sql`select id from contactos where telefono = '+56922222222'`;
  const [v] = await sql`select id from conversaciones where contacto_id = ${c.id} and canal = 'whatsapp'`;
  const { enviar } = await import('../supabase/functions/_compartido/enviar.ts');
  const r = await enviar({ conversacion_id: v.id, autor: 'flujo', plantilla: { nombre: 'recompra', variables: ['a', 'b'] } });
  igual(r.error, 'modo_prueba', 'bloqueado');
  await sql`update negocio set modo_prueba = false`;
});

await prueba('Pantallas: una persona del equipo envía; fuera de 24 h solo plantilla', async () => {
  const [u] = await sql`select user_id from equipo where email = 'dueno@aurora.cl'`;
  const token = await jwt({ role: 'authenticated', sub: u.user_id, email: 'dueno@aurora.cl' });
  const auth = { Authorization: `Bearer ${token}` };
  const r = await llamar('acciones', { accion: 'enviar', conversacion_id: convId, texto: 'Te lo envío hoy' }, auth);
  igual(r.json.ok, true, 'enviar');
  await sql`update conversaciones set ventana_hasta = now() - interval '1 hour' where id = ${convId}`;
  const r2 = await llamar('acciones', { accion: 'enviar', conversacion_id: convId, texto: 'hola?' }, auth);
  igual(r2.json.error, 'fuera_de_ventana', 'ventana');
  const r3 = await llamar('acciones', { accion: 'enviar_plantilla', conversacion_id: convId, plantilla: 'recompra', variables: ['Camila', 'crema'] }, auth);
  igual(r3.json.ok, true, 'plantilla fuera de ventana');
  const extraño = await jwt({ role: 'authenticated', sub: crypto.randomUUID(), email: 'otro@x.cl' });
  igual((await llamar('acciones', { accion: 'enviar', conversacion_id: convId, texto: 'x' }, { Authorization: `Bearer ${extraño}` })).status, 401, 'fuera del equipo');
});

await prueba('Agregar persona al equipo (solo el dueño)', async () => {
  const [u] = await sql`select user_id from equipo where email = 'dueno@aurora.cl'`;
  const token = await jwt({ role: 'authenticated', sub: u.user_id, email: 'dueno@aurora.cl' });
  const r = (await llamar('acciones', { accion: 'agregar_persona', email: 'Ana@Aurora.cl', nombre: 'Ana', rol: 'agente' }, { Authorization: `Bearer ${token}` })).json;
  ok(r.ok && r.clave_temporal, JSON.stringify(r));
  const [a] = await sql`select user_id, rol from equipo where email = 'ana@aurora.cl'`;
  const tokenAna = await jwt({ role: 'authenticated', sub: a.user_id, email: 'ana@aurora.cl' });
  const r2 = (await llamar('acciones', { accion: 'agregar_persona', email: 'x@y.cl' }, { Authorization: `Bearer ${tokenAna}` })).json;
  igual(r2.ok, false, 'agente no puede agregar');
});

await prueba('Chat web: responde, respeta el dominio y el límite por minuto', async () => {
  const pedir = (texto: string, origen = 'https://tienda.prueba') => funciones['chat-web'](new Request(`${SUPA}/functions/v1/chat-web`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origen }, body: JSON.stringify({ visitante: 'visitante-123456', texto }),
  }));
  igual((await pedir('hola', 'https://otro-sitio.com')).status, 403, 'otro dominio');
  const r = await pedir('busco una crema');
  igual(r.status, 200, 'post');
  await terminarPendientes();
  const g = await funciones['chat-web'](new Request(`${SUPA}/functions/v1/chat-web?visitante=visitante-123456`, { headers: { Origin: 'https://tienda.prueba' } }));
  const { mensajes } = await g.json();
  igual(mensajes.map((m: any) => m.autor), ['cliente', 'ia'], 'conversación web');
  let ultimo = 0;
  for (let i = 0; i < 10; i++) ultimo = (await pedir(`msg ${i}`)).status;
  igual(ultimo, 429, 'límite por minuto');
  await terminarPendientes();
});

await prueba('Correo: sin configurar no hace nada; configurado responde en el mismo hilo', async () => {
  igual((await llamar('correo', {}, interno)).json.omitido, 'correo sin configurar', 'apagado');
  Deno.env.set('GMAIL_CLIENT_ID', 'id.apps.googleusercontent.com');
  Deno.env.set('GMAIL_CLIENT_SECRET', 'GOCSPX-prueba');
  Deno.env.set('GMAIL_REFRESH_TOKEN', '1//prueba');
  igual((await llamar('correo', {}, interno)).json.nuevos, 0, 'primera vuelta solo deja el cursor');
  gmailNuevos = ['carla', 'g-noti'];
  const r = (await llamar('correo', {}, interno)).json;
  igual([r.nuevos, r.respondidos], [2, 1], 'una persona y un aviso automático');
  const c = correosEnviados.at(-1);
  igual(c.threadId, 'hilo-carla', 'mismo hilo');
  ok(c.crudo.includes('To: carla@cliente.cl') && c.crudo.includes('In-Reply-To: <carla@mail.cliente.cl>'), c.crudo.slice(0, 300));
  const cuerpo = new TextDecoder().decode(Uint8Array.from(atob(c.crudo.split('\r\n\r\n')[1].replace(/\r\n/g, '')), (x) => x.charCodeAt(0)));
  ok(cuerpo.includes('Crema Aurora') && !cuerpo.includes('*'), `sin asteriscos: ${cuerpo}`);
  const [m] = await sql`select m.texto from mensajes m join conversaciones v on v.id = m.conversacion_id join contactos k on k.id = v.contacto_id
    where k.email = 'carla@cliente.cl' and m.direccion = 'entra'`;
  ok(m.texto.startsWith('Consulta por crema') && !m.texto.includes('mensaje anterior'), `sin la cita: ${m.texto}`);
});

await prueba('Correo: si llegan muchos, responde 6 por vuelta y el resto queda en fila', async () => {
  gmailNuevos = Array.from({ length: 8 }, (_, i) => `persona${i}`);
  const a = (await llamar('correo', {}, interno)).json;
  igual([a.respondidos, a.en_fila], [6, 2], 'primera vuelta');
  const b = (await llamar('correo', {}, interno)).json;
  igual([b.respondidos, b.en_fila], [2, 0], 'segunda vuelta');
  for (const k of ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN']) Deno.env.delete(k);
});

await prueba('Mercado Libre: responde sin links ni teléfonos, una sola vez, y guarda el token nuevo', async () => {
  Deno.env.set('MELI_CLIENT_ID', '123');
  Deno.env.set('MELI_CLIENT_SECRET', 'secreto-meli');
  Deno.env.set('MELI_REFRESH_TOKEN', 'TG-original');
  meliPreguntas = [{ id: 7771, item_id: 'MLC1', text: '¿Tiene stock? ¿me da su whatsapp?', from: { id: 555 } }];
  const r = (await llamar('meli', {}, interno)).json;
  igual([r.preguntas, r.respondidas], [1, 1], 'respondida');
  const a = meliRespuestas.at(-1);
  igual(a.question_id, 7771, 'pregunta');
  ok(a.text.includes('Crema Aurora') && !/https?:|www\.|\*/.test(a.text), `texto limpio: ${a.text}`);
  const [v] = await sql`select secret from vault.secrets where name = 'meli_refresh_token'`;
  igual(v?.secret, 'TG-rotado', 'token rotado en la bóveda');
  const r2 = (await llamar('meli', {}, interno)).json;
  igual([r2.respondidas, meliRespuestas.length], [0, 1], 'no responde dos veces');
  meliPreguntas = [];
  for (const k of ['MELI_CLIENT_ID', 'MELI_CLIENT_SECRET', 'MELI_REFRESH_TOKEN']) Deno.env.delete(k);
});

await prueba('Chat web: al abrir con historial largo trae los últimos mensajes', async () => {
  const [c] = await sql`insert into contactos (web_id, origen) values ('visitante-largo-0001', 'web') returning id`;
  const [v] = await sql`insert into conversaciones (contacto_id, canal) values (${c.id}, 'web') returning id`;
  for (let i = 0; i < 60; i++) {
    await sql`insert into mensajes (conversacion_id, canal, direccion, autor, texto, creado)
      values (${v.id}, 'web', 'entra', 'cliente', ${`m${i}`}, now() - ${`${60 - i} seconds`}::interval)`;
  }
  const g = await funciones['chat-web'](new Request(`${SUPA}/functions/v1/chat-web?visitante=visitante-largo-0001`, { headers: { Origin: 'https://tienda.prueba' } }));
  const { mensajes } = await g.json();
  igual([mensajes.length, mensajes[0].texto, mensajes.at(-1).texto], [50, 'm10', 'm59'], 'los últimos 50, en orden');
});

await prueba('Importar 90 días de Shopify sin disparar flujos', async () => {
  const r = (await accion('importar_shopify', { dias: 90 })).json;
  igual([r.ok, r.pedidos], [true, 1], 'importar');
  const [c] = await sql`select nombre, n_pedidos from contactos where email = 'antigua@cliente.cl'`;
  igual([c.nombre, c.n_pedidos], ['Antonia Rojas', 1], 'contacto');
  const [n] = await sql`select count(*)::int n from flujo_ejecuciones e join pedidos p on e.ciclo = 'pedido-' || p.shopify_id where p.shopify_id = '5001'`;
  igual(n.n, 0, 'sin flujos');
});

await prueba('Probar el agente desde Conocimiento', async () => {
  const r = (await accion('probar_agente', { texto: '¿tienen crema?' })).json;
  ok(r.ok && r.respuesta.includes('Crema Aurora') && r.herramientas.length === 2 && r.costo_usd > 0, JSON.stringify(r));
});

await prueba('Salud: semáforo completo', async () => {
  const r = (await accion('revisar_salud')).json;
  const claves = r.salud.revisiones.map((x: any) => x.clave);
  igual(claves, ['entrantes', 'saldo_ia', 'reloj', 'envios', 'mudos', 'base', 'saldo_whatsapp'], 'revisiones');
  const ia = r.salud.revisiones.find((x: any) => x.clave === 'saldo_ia');
  igual(ia.estado, 'rojo', 'el tope de la llave (US$1,25) manda sobre el saldo de la cuenta (US$21,50)');
  const reloj_ = r.salud.revisiones.find((x: any) => x.clave === 'reloj');
  igual(reloj_.estado, 'verde', 'reloj late');
});

await prueba('./probar: limpiar lo de prueba', async () => {
  await sql`insert into contactos (telefono) values ('+56900000001')`;
  const r = (await accion('limpiar_prueba')).json;
  ok(r.ok && r.borrados >= 1, JSON.stringify(r));
});

await sql.end();
console.log(fallas ? `\n${fallas} prueba(s) fallaron\n` : '\nTodo bien\n');
Deno.exit(fallas ? 1 : 0);
