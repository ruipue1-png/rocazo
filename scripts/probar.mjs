// ./probar — simula un cliente real por cada canal y revisa que el CRM responda. No le escribe a nadie:
// usa números de prueba (+5690000000X) que nunca salen a WhatsApp, y al final borra lo que creó.
import { createHmac, randomUUID } from 'node:crypto';
import { accion, amarillo, gris, leerEnv, negrita, rojo, semaforo, urlProyecto, verde } from './comun.mjs';

const e = leerEnv();
if (!e?.CRM_CLAVE) { console.log(rojo('Primero corre ./instalar.')); process.exit(1); }
const base = `${urlProyecto(e)}/functions/v1`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const resultados = [];

async function paso(nombre, fn) {
  const t = Date.now();
  process.stdout.write(`  ${nombre}… `);
  try {
    const detalle = await fn();
    resultados.push(true);
    console.log(`${verde('bien')} ${gris(`${((Date.now() - t) / 1000).toFixed(1)} s`)}${detalle ? `\n    ${gris(detalle)}` : ''}`);
  } catch (err) {
    resultados.push(false);
    console.log(`${rojo('mal')}\n    ${err.message}`);
  }
}

async function esperarRespuesta(filtro, minimoSalientes = 1, segundos = 45) {
  for (let i = 0; i < segundos / 3; i++) {
    await esperar(3000);
    const r = await accion(e, 'leer_prueba', filtro);
    const salientes = (r.mensajes ?? []).filter((m) => m.direccion === 'sale');
    if (salientes.length >= minimoSalientes) return r;
    if (r.conversaciones?.some((c) => c.estado === 'humano')) return r;
  }
  throw new Error('Pasaron 45 s y la IA no respondió. Corre ./salud y revisa "Respuestas de la IA" y "Saldo de la IA".');
}

/** La IA tiene que haber escrito algo. Si la conversación pasó a una persona, dice por qué. */
function exigirRespuesta(r) {
  const ia = (r.mensajes ?? []).filter((m) => m.direccion === 'sale' && m.autor === 'ia').pop();
  if (ia?.texto) return ia;
  const motivo = String(r.registro?.error ?? (r.registro?.resultado === 'mudo' ? 'la IA no escribió nada' : 'sin detalle')).slice(0, 200);
  throw new Error(`La IA no contestó y la conversación pasó a una persona (así nadie queda sin respuesta).\n    Motivo: ${motivo}\n    Si dice 401 o "User not found": la llave de OpenRouter no sirve. Si dice 402: no hay saldo. Ver docs/CUENTAS.md.`);
}

console.log(negrita('\nCRM E2E · prueba de punta a punta\n'));
await accion(e, 'limpiar_prueba');

await paso('El motor responde', async () => {
  const r = await fetch(`${base}/reloj`, { method: 'POST', headers: { 'x-crm-clave': e.CRM_CLAVE } }).then((x) => x.json());
  if (!r.ok) throw new Error(r.error ?? 'el reloj falló');
  return `reloj: ${r.ejecuciones} flujos avanzados, ${r.ms} ms`;
});

let costoTurno = null;
if (e.YCLOUD_WEBHOOK_SECRET) {
  await paso('WhatsApp: entra un mensaje y la IA contesta', async () => {
    const cuerpo = JSON.stringify({
      type: 'whatsapp.inbound_message.received',
      whatsappInboundMessage: {
        id: `prueba-${randomUUID()}`, from: '+56900000001', to: e.YCLOUD_NUMERO, type: 'text',
        text: { body: 'Hola! ¿Qué me recomiendas y cuánto cuesta?' }, customerProfile: { name: 'Cliente Prueba' },
      },
    });
    const t = Math.floor(Date.now() / 1000);
    const firma = createHmac('sha256', e.YCLOUD_WEBHOOK_SECRET).update(`${t}.${cuerpo}`).digest('hex');
    const res = await fetch(`${base}/whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'YCloud-Signature': `t=${t},s=${firma}` }, body: cuerpo });
    if (res.status !== 200) throw new Error(`El webhook respondió ${res.status}`);
    const r = await esperarRespuesta({ telefono: '+56900000001' });
    const ia = exigirRespuesta(r);
    costoTurno = r.registro?.costo_usd ?? null;
    return `IA: "${ia.texto.slice(0, 140)}"\n    ${r.registro?.herramientas?.length ? `usó: ${r.registro.herramientas.join(', ')} · ` : ''}costo US$ ${Number(costoTurno ?? 0).toFixed(4)} · ${r.registro?.duracion_ms ?? '?'} ms`;
  });

  await paso('WhatsApp: una firma falsa se rechaza', async () => {
    const res = await fetch(`${base}/whatsapp`, { method: 'POST', headers: { 'YCloud-Signature': `t=${Math.floor(Date.now() / 1000)},s=falsa` }, body: '{}' });
    if (res.status !== 401) throw new Error(`Se aceptó un mensaje sin firma válida (${res.status}). Revisa YCLOUD_WEBHOOK_SECRET.`);
  });
} else console.log(amarillo('  WhatsApp: sin conectar, se salta.'));

await paso('Chat web: un visitante pregunta y la IA contesta', async () => {
  const visitante = `prueba-${randomUUID().slice(0, 8)}`;
  const res = await fetch(`${base}/chat-web`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(e.TIENDA_URL ? { Origin: new URL(e.TIENDA_URL).origin } : {}) },
    body: JSON.stringify({ visitante, texto: '¿Hacen envíos a regiones?' }),
  });
  if (res.status !== 200) throw new Error(`El chat respondió ${res.status}: ${await res.text()}`);
  const r = await esperarRespuesta({ web_id: visitante });
  return `IA: "${exigirRespuesta(r).texto.slice(0, 140)}"`;
});

if (e.SHOPIFY_CLIENT_SECRET) {
  await paso('Shopify: llega un pedido y queda en la ficha', async () => {
    const cuerpo = JSON.stringify({
      id: 990000000001, name: '#PRUEBA', email: 'prueba@crm-e2e.test', phone: '+56900000002', created_at: new Date().toISOString(),
      total_price: '19990', currency: 'CLP', financial_status: 'paid', fulfillment_status: null,
      line_items: [{ title: 'Producto de prueba', quantity: 1, variant_id: 1 }],
      customer: { id: 990000000002, first_name: 'Pedido', last_name: 'Prueba', phone: '+56900000002' },
    });
    const firma = createHmac('sha256', e.SHOPIFY_CLIENT_SECRET).update(cuerpo, 'utf8').digest('base64');
    const res = await fetch(`${base}/shopify`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Hmac-Sha256': firma, 'X-Shopify-Topic': 'orders/create' }, body: cuerpo });
    if (res.status !== 200) throw new Error(`El webhook respondió ${res.status}`);
    await esperar(1500);
    const r = await accion(e, 'leer_prueba', { telefono: '+56900000002' });
    if (!r.pedidos?.length) throw new Error('El pedido no quedó guardado.');
    return `${r.contacto.nombre}: ${r.pedidos.length} pedido, ${r.contacto.n_pedidos} compra en su ficha`;
  });
} else console.log(amarillo('  Shopify: sin conectar, se salta.'));

await paso('Salud', async () => {
  const r = await accion(e, 'revisar_salud');
  if (!r.ok) throw new Error(r.error);
  console.log('');
  semaforo(r.salud.revisiones);
  return '';
});

await accion(e, 'limpiar_prueba');
const malas = resultados.filter((x) => !x).length;
console.log(malas ? rojo(`\n${malas} prueba(s) fallaron. Pégale a Claude el texto en rojo.\n`) : verde(`\n✓ Todo bien.${costoTurno !== null ? ` Un turno del agente costó US$ ${Number(costoTurno).toFixed(4)}.` : ''}\n`));
process.exit(malas ? 1 : 0);
