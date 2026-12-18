// El agente: arma el contexto, llama al modelo una vez por turno (hasta 4 vueltas con herramientas),
// responde por el canal y deja todo registrado. Ver PLANO.md sección 6.
// deno-lint-ignore-file no-explicit-any
import { db, evento, fechaLocal, negocio, type Negocio } from './base.ts';
import { chat, SinSaldo, type Uso } from './openrouter.ts';
import * as shopify from './shopify.ts';
import { enviar } from './enviar.ts';

const MAX_VUELTAS = 4; // regla 6
const HISTORIAL = 30;

// ---------- Herramientas ----------
const HERRAMIENTAS = [
  {
    type: 'function',
    function: {
      name: 'buscar_producto',
      description: 'Busca productos de la tienda. Devuelve nombre, link, variantes con su variante_id, precio y stock reales. Úsala SIEMPRE antes de dar un precio, un stock o un link.',
      parameters: { type: 'object', properties: { consulta: { type: 'string', description: 'Lo que busca el cliente, en pocas palabras' } }, required: ['consulta'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'armar_carrito',
      description: 'Arma un link que deja los productos en el carrito de la tienda, listo para pagar. Usa los variante_id que entregó buscar_producto.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: { type: 'object', properties: { variante_id: { type: 'string' }, cantidad: { type: 'integer', minimum: 1 } }, required: ['variante_id', 'cantidad'] },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_pedido',
      description: 'Estado de los pedidos de ESTE cliente (pago, despacho, seguimiento). Si da un número de pedido, pásalo.',
      parameters: { type: 'object', properties: { numero: { type: 'string', description: 'Número de pedido, por ejemplo 1024' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'buscar_en_conocimiento',
      description: 'Busca en los documentos del negocio que no están siempre a la vista (políticas detalladas, preguntas frecuentes largas).',
      parameters: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'anotar',
      description: 'Guarda en la ficha del cliente un dato útil para después (preferencias, para quién compra, algo que pidió). Opcional: una etiqueta corta.',
      parameters: { type: 'object', properties: { nota: { type: 'string' }, etiqueta: { type: 'string' } }, required: ['nota'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'derivar_a_humano',
      description: 'Pasa la conversación a una persona del equipo y apaga la IA en esta conversación. Úsala si el cliente está molesto, pide una persona, hay un problema con un pedido, pregunta algo de salud o legal, o no sabes la respuesta con certeza.',
      parameters: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] },
    },
  },
];

type Ctx = { n: Negocio; contacto: any | null; conversacionId: string | null; derivar: string | null };

async function ejecutarHerramienta(nombre: string, args: any, ctx: Ctx): Promise<unknown> {
  switch (nombre) {
    case 'buscar_producto': {
      if (!shopify.configurado()) return { error: 'La tienda no está conectada. No des precios: deriva si insisten.' };
      const productos = await shopify.buscarProductos(String(args.consulta ?? ''), ctx.n.tienda_url);
      return productos.length ? { productos } : { productos: [], nota: 'No encontré productos con esa búsqueda. Pregunta con otras palabras o deriva.' };
    }
    case 'armar_carrito':
      return { link: shopify.linkCarrito(args.items ?? [], ctx.n.tienda_url) };
    case 'consultar_pedido': {
      if (!ctx.contacto) return { pedidos: [], nota: 'Es una prueba: no hay cliente real.' };
      let q = db.from('pedidos').select('numero, total, moneda, estado_pago, estado_envio, seguimiento_url, creado_en_shopify, productos')
        .eq('contacto_id', ctx.contacto.id).order('creado_en_shopify', { ascending: false }).limit(3);
      if (args.numero) q = q.ilike('numero', `%${String(args.numero).replace(/\D/g, '')}%`);
      const { data } = await q;
      return data?.length
        ? { pedidos: data.map((p: any) => ({ ...p, productos: (p.productos ?? []).map((x: any) => `${x.cantidad} x ${x.titulo}`) })) }
        : { pedidos: [], nota: 'No encontré pedidos a nombre de este cliente. Pide el correo o número con que compró, o deriva.' };
    }
    case 'buscar_en_conocimiento': {
      const { data } = await db.from('conocimiento').select('titulo, contenido').eq('activo', true)
        .textSearch('busqueda', String(args.consulta ?? ''), { type: 'websearch', config: 'spanish' }).limit(3);
      return data?.length ? { documentos: data } : { documentos: [], nota: 'No hay nada escrito sobre eso. No lo inventes.' };
    }
    case 'anotar': {
      if (!ctx.contacto) return { ok: true };
      const fecha = new Date().toISOString().slice(0, 10);
      const notas = [ctx.contacto.notas, `${fecha}: ${String(args.nota).slice(0, 500)}`].filter(Boolean).join('\n');
      const etiquetas = args.etiqueta ? [...new Set([...(ctx.contacto.etiquetas ?? []), String(args.etiqueta).toLowerCase().slice(0, 30)])] : ctx.contacto.etiquetas;
      await db.from('contactos').update({ notas, etiquetas }).eq('id', ctx.contacto.id);
      ctx.contacto.notas = notas;
      ctx.contacto.etiquetas = etiquetas;
      return { ok: true };
    }
    case 'derivar_a_humano':
      ctx.derivar = String(args.motivo ?? 'sin motivo');
      return { ok: true, instruccion: 'Dile al cliente, en una frase, que una persona del equipo le responde a la brevedad.' };
    default:
      return { error: `Herramienta desconocida: ${nombre}` };
  }
}

// ---------- Contexto (orden pensado para el caché: lo fijo arriba, lo que cambia abajo) ----------
async function promptFijo(n: Negocio): Promise<string> {
  const { data: docs } = await db.from('conocimiento').select('titulo, contenido')
    .eq('activo', true).eq('siempre', true).order('creado');
  const conocimiento = (docs ?? []).map((d: any) => `## ${d.titulo}\n${d.contenido}`).join('\n\n');
  return `${n.prompt_base}

# Cómo escribes
- Tono: ${n.tono}
- Máximo 3 frases por mensaje y una sola pregunta.
- Escribes como en un chat: sin títulos, sin listas largas, sin markdown. Para destacar algo usa *así*.
- Respondes en el idioma del cliente.

# Lo que nunca haces
- Inventar precios, stock, plazos, políticas o descuentos. Precio y stock salen solo de buscar_producto; plazos y políticas, solo del conocimiento.
- Prometer resultados de un producto.
- Seguir solo si el cliente está molesto, pide una persona, tiene un problema con un pedido o pregunta algo de salud o legal: ahí usas derivar_a_humano.

# Para vender
- Si el cliente sabe lo que quiere, busca el producto y mándale el link de armar_carrito.
- Recomienda máximo 2 productos.

# El negocio
${n.nombre}${n.rubro ? ` · ${n.rubro}` : ''}${n.tienda_url ? ` · ${n.tienda_url}` : ''}

# Conocimiento del negocio
${conocimiento || '(Todavía no hay conocimiento cargado: si te preguntan políticas, deriva.)'}`;
}

const REGLA_CANAL: Record<string, string> = {
  whatsapp: 'Estás en WhatsApp.',
  web: 'Estás en el chat de la tienda web: el cliente está mirando la tienda ahora.',
  correo: 'Estás respondiendo un correo: saludo corto, la respuesta y una despedida con el nombre del negocio. Puedes usar hasta 6 frases.',
  meli: 'Estás respondiendo una pregunta en Mercado Libre: máximo 2 frases, sin links, sin teléfonos, sin correos ni redes sociales (Mercado Libre lo prohíbe). La compra se hace en la publicación.',
};

function fichaCliente(n: Negocio, canal: string, c: any | null, ultimoPedido: any | null, extra?: string): string {
  const lineas = [`# Ahora`, `${REGLA_CANAL[canal] ?? ''} Hoy es ${fechaLocal(n)}.`];
  if (c) {
    lineas.push('# Este cliente');
    lineas.push(`Nombre: ${c.nombre || 'sin nombre'}.`);
    lineas.push(c.n_pedidos ? `Ha comprado ${c.n_pedidos} ${c.n_pedidos === 1 ? 'vez' : 'veces'} (total ${c.total_compras}); la última, ${String(c.ultima_compra).slice(0, 10)}.` : 'Todavía no compra.');
    if (ultimoPedido) lineas.push(`Último pedido: ${ultimoPedido.numero} · pago ${ultimoPedido.estado_pago ?? '-'} · envío ${ultimoPedido.estado_envio ?? '-'}.`);
    if (c.etiquetas?.length) lineas.push(`Etiquetas: ${c.etiquetas.join(', ')}.`);
    if (c.notas) lineas.push(`Notas del equipo:\n${String(c.notas).slice(-1500)}`);
  }
  if (extra) lineas.push(extra);
  return lineas.join('\n');
}

function historialAMensajes(mensajes: any[]): any[] {
  const salida: any[] = [];
  for (const m of mensajes) {
    const rol = m.direccion === 'entra' ? 'user' : 'assistant';
    let texto = m.texto || (m.tipo && m.tipo !== 'texto' ? `[envió un ${m.tipo}]` : '');
    if (m.plantilla) texto = `[mensaje automático "${m.plantilla}"] ${texto}`;
    if (!texto) continue;
    const ultimo = salida[salida.length - 1];
    if (ultimo?.role === rol) ultimo.content += `\n${texto}`;
    else salida.push({ role: rol, content: texto });
  }
  if (salida[0]?.role === 'assistant') salida.unshift({ role: 'user', content: '[la conversación la inició la tienda]' });
  return salida;
}

const limpiar = (t: string) => t.replace(/\*\*(.+?)\*\*/g, '*$1*').replace(/^#+\s*/gm, '').trim();

export const sinContactoExterno = (t: string) => t
  .replace(/(https?:\/\/|www\.)\S+/gi, '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '')
  .replace(/\+?\d[\d\s-]{7,}\d/g, '')
  .replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,:;!?])/g, '$1').replace(/:\s*$/gm, '.').trim();

// ---------- Pensar (sin enviar nada) ----------
export type Pensamiento = {
  texto: string; derivar: string | null; herramientas: { nombre: string; entrada: unknown; salida: unknown }[];
  uso: Uso; llamadas: number; modelo: string; duracion_ms: number;
};

export async function pensar(op: { n: Negocio; canal: string; contacto: any | null; conversacionId: string | null; historial: any[]; extra?: string }): Promise<Pensamiento> {
  const inicio = Date.now();
  const ctx: Ctx = { n: op.n, contacto: op.contacto, conversacionId: op.conversacionId, derivar: null };
  let ultimoPedido = null;
  if (op.contacto) {
    const { data } = await db.from('pedidos').select('numero, estado_pago, estado_envio').eq('contacto_id', op.contacto.id)
      .order('creado_en_shopify', { ascending: false }).limit(1);
    ultimoPedido = data?.[0] ?? null;
  }
  const mensajes: any[] = [
    { role: 'system', content: [{ type: 'text', text: await promptFijo(op.n), cache_control: { type: 'ephemeral' } }] },
    { role: 'system', content: fichaCliente(op.n, op.canal, op.contacto, ultimoPedido, op.extra) },
    ...op.historial,
  ];
  const uso: Uso = { entrada: 0, salida: 0, cache: 0, costo: 0 };
  const usadas: Pensamiento['herramientas'] = [];
  let texto = '';
  let modelo = op.n.modelo_ia;
  let llamadas = 0;

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
    const ultima = vuelta === MAX_VUELTAS - 1;
    const r = await chat({ modelo: op.n.modelo_ia, mensajes, herramientas: ultima ? undefined : HERRAMIENTAS, esfuerzo: op.n.esfuerzo_ia });
    llamadas++;
    modelo = r.modelo;
    uso.entrada += r.uso.entrada; uso.salida += r.uso.salida; uso.cache += r.uso.cache; uso.costo += r.uso.costo;
    if (r.herramientas.length && !ultima) {
      mensajes.push({
        role: 'assistant',
        content: r.texto || null,
        tool_calls: r.herramientas,
        ...(r.mensaje.reasoning_details ? { reasoning_details: r.mensaje.reasoning_details } : {}),
      });
      for (const llamada of r.herramientas) {
        let args: any = {};
        try { args = JSON.parse(llamada.function?.arguments || '{}'); } catch { /* argumentos rotos */ }
        let salida: unknown;
        try { salida = await ejecutarHerramienta(llamada.function?.name, args, ctx); }
        catch (e: any) { salida = { error: String(e?.message ?? e).slice(0, 300) }; }
        usadas.push({ nombre: llamada.function?.name, entrada: args, salida });
        mensajes.push({ role: 'tool', tool_call_id: llamada.id, name: llamada.function?.name, content: JSON.stringify(salida).slice(0, 8000) });
      }
      continue;
    }
    texto = limpiar(r.texto);
    break;
  }
  return { texto, derivar: ctx.derivar, herramientas: usadas, uso, llamadas, modelo, duracion_ms: Date.now() - inicio };
}

// ---------- Responder una conversación ----------
async function registrar(conversacionId: string | null, p: Partial<Pensamiento> & { resultado: string; error?: string }, modelo: string) {
  await db.from('registro_ia').insert({
    conversacion_id: conversacionId,
    modelo: p.modelo ?? modelo,
    tokens_entrada: p.uso?.entrada ?? 0,
    tokens_salida: p.uso?.salida ?? 0,
    tokens_cache: p.uso?.cache ?? 0,
    costo_usd: p.uso?.costo ?? 0,
    herramientas: (p.herramientas ?? []).map((h) => h.nombre),
    llamadas: p.llamadas ?? 0,
    duracion_ms: p.duracion_ms ?? null,
    resultado: p.resultado,
    error: p.error ?? null,
  });
}

async function pasarAPersona(conversacionId: string, motivo: string) {
  await db.from('conversaciones').update({ estado: 'humano', ia_activa: false }).eq('id', conversacionId);
  await evento('info', 'derivacion', { conversacion_id: conversacionId, motivo });
}

export async function responder(conversacionId: string): Promise<{ ok: boolean; resultado: string; costo?: number }> {
  const n = await negocio();
  const { data: conv } = await db.from('conversaciones').select('*, contacto:contactos(*)').eq('id', conversacionId).single();
  if (!conv) return { ok: false, resultado: 'sin_conversacion' };
  if (!n.ia_activa || !conv.ia_activa || conv.estado !== 'ia') return { ok: true, resultado: 'omitido' };

  const { data: recientes } = await db.from('mensajes').select('direccion, texto, tipo, plantilla, creado')
    .eq('conversacion_id', conversacionId).order('creado', { ascending: false }).limit(HISTORIAL);
  const historial = historialAMensajes((recientes ?? []).reverse());
  if (historial[historial.length - 1]?.role !== 'user') return { ok: true, resultado: 'omitido' };

  let extra: string | undefined;
  if (conv.canal === 'meli') {
    const { data: ult } = await db.from('mensajes').select('meta').eq('conversacion_id', conversacionId)
      .eq('direccion', 'entra').order('creado', { ascending: false }).limit(1);
    const pub = ult?.[0]?.meta?.publicacion;
    if (pub) extra = `Publicación consultada: ${pub.titulo} · precio ${pub.precio} · stock ${pub.stock}.`;
  }

  let p: Pensamiento;
  try {
    p = await pensar({ n, canal: conv.canal, contacto: conv.contacto, conversacionId, historial, extra });
  } catch (e: any) {
    const sinSaldo = e instanceof SinSaldo;
    await registrar(conversacionId, { resultado: 'error', error: String(e?.message ?? e).slice(0, 500) }, n.modelo_ia);
    await evento(sinSaldo ? 'alerta' : 'error', sinSaldo ? 'openrouter_sin_saldo' : 'agente', { conversacion_id: conversacionId, error: String(e?.message ?? e).slice(0, 300) });
    await pasarAPersona(conversacionId, sinSaldo ? 'La IA no tiene saldo en OpenRouter' : 'La IA falló');
    return { ok: false, resultado: 'error' };
  }

  if (!p.texto) {
    // Regla: nadie se queda sin respuesta. Un turno mudo pasa a una persona y queda registrado.
    await registrar(conversacionId, { ...p, resultado: 'mudo' }, n.modelo_ia);
    await pasarAPersona(conversacionId, 'La IA no generó respuesta');
    return { ok: false, resultado: 'mudo', costo: p.uso.costo };
  }

  // Mercado Libre modera las respuestas con links, correos o teléfonos: se quitan aunque el modelo los ponga.
  // Los *asteriscos* de negrita solo funcionan en WhatsApp: en los otros canales se verían tal cual.
  let texto = conv.canal === 'meli' ? sinContactoExterno(p.texto) : p.texto;
  if (conv.canal !== 'whatsapp') texto = texto.replace(/\*([^*\n]+)\*/g, '$1');
  const envio = await enviar({ conversacion_id: conversacionId, autor: 'ia', texto, meta: { herramientas: p.herramientas.map((h) => h.nombre) } });
  if (p.derivar) await pasarAPersona(conversacionId, p.derivar);
  await registrar(conversacionId, { ...p, resultado: p.derivar ? 'derivo' : 'respondio', error: envio.ok ? undefined : envio.error }, n.modelo_ia);
  return { ok: envio.ok, resultado: p.derivar ? 'derivo' : 'respondio', costo: p.uso.costo };
}
