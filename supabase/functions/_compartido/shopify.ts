// Shopify: Admin GraphQL API con el "client credentials grant" (app del Dev Dashboard en tu propia tienda).
// Docs: https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens
// deno-lint-ignore-file no-explicit-any
import { aBase64, env, hmac, igualesSeguro } from './base.ts';

export const VERSION = '2026-10';
export const TEMAS = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'CHECKOUTS_CREATE', 'CHECKOUTS_UPDATE', 'CUSTOMERS_CREATE'];

export const tienda = () => env('SHOPIFY_TIENDA').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
export const configurado = () => !!tienda() && !!env('SHOPIFY_CLIENT_ID') && !!env('SHOPIFY_CLIENT_SECRET');

let token: { valor: string; vence: number } | null = null;

async function obtenerToken(): Promise<string> {
  if (token && token.vence > Date.now()) return token.valor;
  const res = await fetch(`https://${tienda()}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: env('SHOPIFY_CLIENT_ID'),
      client_secret: env('SHOPIFY_CLIENT_SECRET'),
      grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Shopify no entregó acceso (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  token = { valor: j.access_token, vence: Date.now() + Math.max(60, (j.expires_in ?? 86399) - 600) * 1000 };
  return token.valor;
}

export async function graphql(query: string, variables: Record<string, unknown> = {}): Promise<any> {
  for (let intento = 0; intento < 2; intento++) {
    const res = await fetch(`https://${tienda()}/admin/api/${VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await obtenerToken() },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401 && intento === 0) { token = null; continue; }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.errors) throw new Error(`Shopify ${res.status}: ${JSON.stringify(j.errors ?? j).slice(0, 300)}`);
    return j.data;
  }
}

/** Firma del webhook: base64(HMAC-SHA256(secreto de la app, cuerpo crudo)). */
export async function firmaValida(cuerpo: string, encabezado: string | null): Promise<boolean> {
  const secreto = env('SHOPIFY_WEBHOOK_SECRET') || env('SHOPIFY_CLIENT_SECRET');
  if (!secreto || !encabezado) return false;
  return igualesSeguro(aBase64(await hmac('SHA-256', secreto, cuerpo)), encabezado.trim());
}

// ---------- Productos (regla 8: precio y stock solo desde aquí) ----------
const Q_PRODUCTOS = `query($q: String!) {
  products(first: 5, query: $q, sortKey: RELEVANCE) {
    nodes {
      title handle onlineStoreUrl description status totalInventory tracksInventory
      variants(first: 10) { nodes { legacyResourceId title price compareAtPrice availableForSale inventoryQuantity } }
    }
  }
}`;

export function dominioTienda(tiendaUrl?: string | null): string {
  const base = (tiendaUrl || '').trim().replace(/\/+$/, '');
  if (base) return base.startsWith('http') ? base : `https://${base}`;
  return `https://${tienda()}`;
}

function limpiarConsulta(texto: string): string[] {
  const palabras = texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ\s-]/g, ' ').split(/\s+/).filter((p) => p.length > 2);
  return [...new Set(palabras)];
}

export async function buscarProductos(consulta: string, tiendaUrl?: string | null) {
  const palabras = limpiarConsulta(consulta);
  const intentos = [palabras.join(' '), ...palabras.sort((a, b) => b.length - a.length).slice(0, 3)].filter(Boolean);
  const vistos = new Map<string, any>();
  for (const q of intentos) {
    const d = await graphql(Q_PRODUCTOS, { q: `${q} status:active` });
    for (const p of d?.products?.nodes ?? []) vistos.set(p.handle, p);
    if (vistos.size >= 3) break;
  }
  const dominio = dominioTienda(tiendaUrl);
  return [...vistos.values()].slice(0, 5).map((p) => ({
    producto: p.title,
    url: p.onlineStoreUrl ?? `${dominio}/products/${p.handle}`,
    descripcion: String(p.description ?? '').slice(0, 300),
    variantes: (p.variants?.nodes ?? []).map((v: any) => ({
      variante_id: String(v.legacyResourceId),
      nombre: v.title,
      precio: v.price,
      precio_antes: v.compareAtPrice,
      disponible: v.availableForSale,
      stock: p.tracksInventory ? v.inventoryQuantity : 'sin control de stock',
    })),
  }));
}

export function linkCarrito(items: { variante_id: string; cantidad: number }[], tiendaUrl?: string | null): string {
  const partes = items
    .map((i) => ({ id: String(i.variante_id).replace(/\D/g, ''), q: Math.max(1, Math.min(20, Math.round(i.cantidad || 1))) }))
    .filter((i) => i.id)
    .map((i) => `${i.id}:${i.q}`);
  if (!partes.length) throw new Error('No hay variantes válidas para el carrito');
  return `${dominioTienda(tiendaUrl)}/cart/${partes.join(',')}`;
}

// ---------- Webhooks ----------
export async function crearWebhooks(url: string): Promise<{ tema: string; estado: string }[]> {
  const m = `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }`;
  const resultado = [];
  for (const tema of TEMAS) {
    const d = await graphql(m, { topic: tema, sub: { uri: url, format: 'JSON' } });
    const errores = d?.webhookSubscriptionCreate?.userErrors ?? [];
    const yaExiste = errores.some((e: any) => /taken|already|existe/i.test(e.message));
    resultado.push({ tema, estado: errores.length && !yaExiste ? `error: ${errores[0].message}` : 'ok' });
  }
  return resultado;
}

// ---------- Importar pedidos recientes (para que la recompra parta con historia) ----------
export async function pedidosDesde(desdeISO: string, maximo = 500): Promise<any[]> {
  const q = `query($q: String!, $cursor: String) {
    orders(first: 100, after: $cursor, sortKey: CREATED_AT, reverse: true, query: $q) {
      pageInfo { hasNextPage endCursor }
      nodes {
        legacyResourceId name createdAt cancelledAt email phone checkoutToken
        displayFinancialStatus displayFulfillmentStatus statusPageUrl
        totalPriceSet { shopMoney { amount currencyCode } }
        customer { legacyResourceId firstName lastName email phone }
        shippingAddress { phone firstName }
        lineItems(first: 20) { nodes { title quantity variant { legacyResourceId } } }
        fulfillments(first: 3) { createdAt trackingInfo(first: 1) { url } }
      }
    }
  }`;
  const todos: any[] = [];
  let cursor: string | null = null;
  do {
    const d: any = await graphql(q, { q: `created_at:>=${desdeISO.slice(0, 10)}`, cursor });
    todos.push(...(d?.orders?.nodes ?? []));
    cursor = d?.orders?.pageInfo?.hasNextPage ? d.orders.pageInfo.endCursor : null;
  } while (cursor && todos.length < maximo);
  return todos;
}
