// Webhooks de Shopify: pedidos, carritos y clientes nuevos.
import { evento, json, negocio } from '../_compartido/base.ts';
import * as shopify from '../_compartido/shopify.ts';
import { desdeWebhook, guardarCarrito, guardarCliente, guardarPedido } from '../_compartido/pedidos.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true, servicio: 'shopify' });
  const cuerpo = await req.text();
  if (!(await shopify.firmaValida(cuerpo, req.headers.get('x-shopify-hmac-sha256')))) return json({ ok: false, error: 'firma' }, 401);

  const tema = req.headers.get('x-shopify-topic') ?? '';
  try {
    const datos = JSON.parse(cuerpo);
    const n = await negocio();
    if (tema === 'orders/create' || tema === 'orders/updated') await guardarPedido(desdeWebhook(datos, n.codigo_pais), true);
    else if (tema === 'checkouts/create' || tema === 'checkouts/update') await guardarCarrito(datos, n.codigo_pais, shopify.dominioTienda(n.tienda_url));
    else if (tema === 'customers/create') await guardarCliente(datos, n.codigo_pais);
  } catch (e) {
    // Shopify reintenta si no recibe 200: lo registramos y respondemos igual para no duplicar.
    await evento('error', 'shopify_webhook', { tema, error: String((e as Error)?.message ?? e) });
  }
  return json({ ok: true });
});
