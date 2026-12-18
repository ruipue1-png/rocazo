// Pedidos, carritos y clientes de Shopify hacia la base. Sirve para los webhooks y para importar historia.
// deno-lint-ignore-file no-explicit-any
import { db, telefonoE164 } from './base.ts';
import { contacto } from './conversaciones.ts';
import { inscribir } from './flujos.ts';

export type Pedido = {
  shopify_id: string; numero: string; total: number; moneda: string; creado: string; cancelado: boolean;
  estado_pago: string | null; estado_envio: string | null; seguimiento_url: string | null; despachado: boolean;
  checkout_token: string | null; productos: { titulo: string; cantidad: number; variante_id: string | null }[];
  cliente: { shopify_id: string | null; nombre: string | null; email: string | null; telefono: string | null };
};

/** Formato de los webhooks (JSON clásico, snake_case). */
export function desdeWebhook(o: any, codigoPais: string): Pedido {
  const f = (o.fulfillments ?? []).find((x: any) => x.tracking_url || x.tracking_urls?.length) ?? o.fulfillments?.[0];
  return {
    shopify_id: String(o.id),
    numero: o.name ?? `#${o.order_number ?? o.id}`,
    total: Number(o.total_price ?? 0),
    moneda: o.currency ?? '',
    creado: o.created_at ?? new Date().toISOString(),
    cancelado: !!o.cancelled_at,
    estado_pago: o.financial_status ?? null,
    estado_envio: o.fulfillment_status ?? null,
    seguimiento_url: f?.tracking_url ?? f?.tracking_urls?.[0] ?? null,
    despachado: o.fulfillment_status === 'fulfilled',
    checkout_token: o.checkout_token ?? null,
    productos: (o.line_items ?? []).map((l: any) => ({ titulo: l.title, cantidad: l.quantity, variante_id: l.variant_id ? String(l.variant_id) : null })),
    cliente: {
      shopify_id: o.customer?.id ? String(o.customer.id) : null,
      nombre: [o.customer?.first_name ?? o.shipping_address?.first_name, o.customer?.last_name].filter(Boolean).join(' ') || null,
      email: o.email ?? o.customer?.email ?? null,
      telefono: telefonoE164(o.phone ?? o.customer?.phone ?? o.shipping_address?.phone ?? o.billing_address?.phone, codigoPais),
    },
  };
}

/** Formato de la API GraphQL (para importar pedidos antiguos). */
export function desdeGraphql(o: any, codigoPais: string): Pedido {
  const estadoEnvio = String(o.displayFulfillmentStatus ?? '').toLowerCase();
  return {
    shopify_id: String(o.legacyResourceId),
    numero: o.name,
    total: Number(o.totalPriceSet?.shopMoney?.amount ?? 0),
    moneda: o.totalPriceSet?.shopMoney?.currencyCode ?? '',
    creado: o.createdAt,
    cancelado: !!o.cancelledAt,
    estado_pago: String(o.displayFinancialStatus ?? '').toLowerCase() || null,
    estado_envio: estadoEnvio || null,
    seguimiento_url: o.fulfillments?.[0]?.trackingInfo?.[0]?.url ?? null,
    despachado: estadoEnvio === 'fulfilled',
    checkout_token: o.checkoutToken ?? null,
    productos: (o.lineItems?.nodes ?? []).map((l: any) => ({ titulo: l.title, cantidad: l.quantity, variante_id: l.variant?.legacyResourceId ? String(l.variant.legacyResourceId) : null })),
    cliente: {
      shopify_id: o.customer?.legacyResourceId ? String(o.customer.legacyResourceId) : null,
      nombre: [o.customer?.firstName ?? o.shippingAddress?.firstName, o.customer?.lastName].filter(Boolean).join(' ') || null,
      email: o.email ?? o.customer?.email ?? null,
      telefono: telefonoE164(o.phone ?? o.customer?.phone ?? o.shippingAddress?.phone, codigoPais),
    },
  };
}

async function contactoDelCliente(cl: Pedido['cliente'], origen: string): Promise<any | null> {
  if (!cl.shopify_id && !cl.telefono && !cl.email) return null;
  return await contacto({ shopify_id: cl.shopify_id, telefono: cl.telefono, email: cl.email }, { nombre: cl.nombre, origen });
}

/** Guarda o actualiza el pedido. Con `disparar`, inscribe en los flujos que correspondan. */
export async function guardarPedido(p: Pedido, disparar: boolean): Promise<{ contacto_id: string | null }> {
  const c = await contactoDelCliente(p.cliente, 'shopify');
  const { data: previo } = await db.from('pedidos').select('id, entregado_en').eq('shopify_id', p.shopify_id).maybeSingle();
  const fila: Record<string, unknown> = {
    contacto_id: c?.id ?? null,
    shopify_id: p.shopify_id,
    numero: p.numero,
    total: p.total,
    moneda: p.moneda,
    productos: p.productos,
    estado_pago: p.cancelado ? 'voided' : p.estado_pago,
    estado_envio: p.estado_envio,
    seguimiento_url: p.seguimiento_url,
    creado_en_shopify: p.creado,
  };
  // El despacho se toma como entrega (si tu courier informa "entregado", también sirve).
  const recienDespachado = p.despachado && !previo?.entregado_en;
  if (recienDespachado) fila.entregado_en = new Date().toISOString();
  await db.from('pedidos').upsert(fila, { onConflict: 'shopify_id' });

  if (p.checkout_token) await db.from('carritos').update({ recuperado: true }).eq('shopify_checkout_id', p.checkout_token);

  if (disparar && c && !p.cancelado) {
    const contexto = { producto: p.productos[0]?.titulo ?? 'tu pedido', pedido: p.numero };
    if (!previo) await inscribir('pedido_creado', c.id, `pedido-${p.shopify_id}`, contexto);
    if (recienDespachado) await inscribir('pedido_entregado', c.id, `pedido-${p.shopify_id}`, contexto);
  }
  return { contacto_id: c?.id ?? null };
}

/** checkouts/create y checkouts/update */
export async function guardarCarrito(k: any, codigoPais: string, tiendaUrl: string) {
  const telefono = telefonoE164(k.phone ?? k.customer?.phone ?? k.shipping_address?.phone ?? k.billing_address?.phone, codigoPais);
  const email = k.email ?? k.customer?.email ?? null;
  const c = (telefono || email || k.customer?.id)
    ? await contacto({ shopify_id: k.customer?.id ? String(k.customer.id) : null, telefono, email },
      { nombre: k.customer?.first_name ?? k.shipping_address?.first_name ?? null, origen: 'shopify' })
    : null;
  const productos = (k.line_items ?? []).map((l: any) => ({ titulo: l.title, cantidad: l.quantity, variante_id: l.variant_id ? String(l.variant_id) : null }));
  // Sin acceso a datos protegidos, Shopify no manda abandoned_checkout_url: se arma el carrito con las variantes.
  const respaldo = productos.filter((x: any) => x.variante_id).map((x: any) => `${x.variante_id}:${x.cantidad}`).join(',');
  const url = k.abandoned_checkout_url ?? (respaldo ? `${tiendaUrl.replace(/\/+$/, '')}/cart/${respaldo}` : null);
  await db.from('carritos').upsert({
    contacto_id: c?.id ?? null,
    shopify_checkout_id: String(k.token ?? k.id),
    url_recuperacion: url,
    total: Number(k.total_price ?? 0),
    moneda: k.currency ?? k.presentment_currency ?? '',
    productos,
    actualizado_en_shopify: k.updated_at ?? new Date().toISOString(),
    recuperado: !!k.completed_at,
  }, { onConflict: 'shopify_checkout_id' });
}

/** customers/create: un lead nuevo entra a la bienvenida si dejó teléfono. */
export async function guardarCliente(u: any, codigoPais: string) {
  const telefono = telefonoE164(u.phone ?? u.default_address?.phone, codigoPais);
  if (!telefono && !u.email) return;
  const c = await contacto({ shopify_id: String(u.id), telefono, email: u.email ?? null },
    { nombre: [u.first_name, u.last_name].filter(Boolean).join(' ') || null, origen: 'shopify' });
  if (telefono && !(u.orders_count > 0)) await inscribir('lead_nuevo', c.id, 'bienvenida', {});
}
