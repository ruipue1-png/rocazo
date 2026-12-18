// Regla 3: TODO lo que sale del CRM pasa por aquí. Un solo lugar para la ventana de 24 h,
// las bajas, el modo prueba, el registro y los errores.
// deno-lint-ignore-file no-explicit-any
import { db, esNumeroDePrueba, evento, negocio } from './base.ts';
import * as ycloud from './canales/ycloud.ts';
import * as gmail from './canales/gmail.ts';
import * as meli from './canales/meli.ts';

export type Envio = {
  conversacion_id: string;
  autor: 'ia' | 'humano' | 'flujo' | 'sistema';
  texto?: string;
  plantilla?: { nombre: string; idioma?: string; variables?: string[] };
  meta?: Record<string, unknown>;
};

export type Resultado = { ok: boolean; mensaje_id?: string; error?: string };

const APROBADA = /^(approved|aprobada)$/i;

function rellenar(cuerpo: string, variables: string[]): string {
  return cuerpo.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => variables[Number(n) - 1] ?? '');
}

export async function enviar(e: Envio): Promise<Resultado> {
  const { data: conv } = await db.from('conversaciones').select('*, contacto:contactos(*)').eq('id', e.conversacion_id).single();
  if (!conv) return { ok: false, error: 'conversacion_no_existe' };
  const c = conv.contacto;
  const n = await negocio();

  if (c.baja && e.autor === 'flujo') return { ok: false, error: 'baja' };
  if (n.modo_prueba && e.autor === 'flujo' && c.telefono !== n.numero_prueba) return { ok: false, error: 'modo_prueba' };

  // Regla 4: pasadas 24 h desde el último mensaje del cliente, solo plantillas aprobadas.
  if (conv.canal === 'whatsapp' && !e.plantilla) {
    if (!conv.ventana_hasta || new Date(conv.ventana_hasta) < new Date()) return { ok: false, error: 'fuera_de_ventana' };
  }

  let texto = (e.texto ?? '').trim();
  let plantilla: any = null;
  if (e.plantilla) {
    let consulta = db.from('plantillas').select('*').eq('nombre', e.plantilla.nombre);
    if (e.plantilla.idioma) consulta = consulta.eq('idioma', e.plantilla.idioma);
    const { data } = await consulta.limit(1);
    plantilla = data?.[0];
    if (!plantilla) return { ok: false, error: `plantilla_no_existe: ${e.plantilla.nombre}` };
    if (!APROBADA.test(plantilla.estado)) return { ok: false, error: `plantilla_no_aprobada: ${e.plantilla.nombre}` };
    // Se mandan exactamente las variables que pide la plantilla: ni más ni menos (Meta rechaza si no calzan).
    const vars = (e.plantilla.variables ?? []).slice(0, plantilla.variables);
    while (vars.length < plantilla.variables) vars.push('-');
    e.plantilla.variables = vars;
    texto = rellenar(plantilla.cuerpo ?? '', vars);
  }
  if (!texto && !plantilla) return { ok: false, error: 'mensaje_vacio' };

  // Para correo y Mercado Libre se responde sobre el último mensaje del cliente.
  const { data: ultimos } = await db.from('mensajes').select('meta')
    .eq('conversacion_id', conv.id).eq('direccion', 'entra').order('creado', { ascending: false }).limit(1);
  const ultimoMeta: any = ultimos?.[0]?.meta ?? {};

  const { data: msg, error: errInsert } = await db.from('mensajes').insert({
    conversacion_id: conv.id,
    canal: conv.canal,
    direccion: 'sale',
    autor: e.autor,
    tipo: plantilla ? 'plantilla' : 'texto',
    texto,
    plantilla: plantilla?.nombre ?? null,
    estado_envio: 'pendiente',
    meta: e.meta ?? {},
  }).select('id').single();
  if (errInsert) return { ok: false, error: `no_se_guardo: ${errInsert.message}` };

  let idExterno = '';
  let error: string | null = null;
  try {
    if (conv.canal === 'whatsapp') {
      if (!c.telefono) throw new Error('el contacto no tiene teléfono');
      if (esNumeroDePrueba(c.telefono)) idExterno = `prueba-${msg.id}`;
      else if (!ycloud.configurado()) throw new Error('WhatsApp sin configurar (YCLOUD_API_KEY / YCLOUD_NUMERO)');
      else if (plantilla) idExterno = await ycloud.enviarPlantilla(c.telefono, plantilla.nombre, plantilla.idioma, e.plantilla?.variables ?? []);
      else idExterno = await ycloud.enviarTexto(c.telefono, texto);
    } else if (conv.canal === 'correo') {
      if (!c.email) throw new Error('el contacto no tiene correo');
      if (!gmail.configurado()) throw new Error('Correo sin configurar (GMAIL_*)');
      idExterno = await gmail.enviar({
        para: c.email,
        asunto: String(ultimoMeta.asunto ?? e.meta?.asunto ?? n.nombre),
        texto,
        hilo: ultimoMeta.hilo ?? null,
        responderA: ultimoMeta.message_id ?? null,
        referencias: ultimoMeta.referencias ?? null,
      });
    } else if (conv.canal === 'meli') {
      if (!ultimoMeta.pregunta_id) throw new Error('no hay pregunta de Mercado Libre que responder');
      idExterno = await meli.responder(String(ultimoMeta.pregunta_id), texto);
    } else {
      idExterno = `web-${msg.id}`; // el chat web lo recoge al consultar
    }
  } catch (err: any) {
    error = String(err?.message ?? err).slice(0, 500);
  }

  await db.from('mensajes').update({
    id_externo: idExterno || null,
    estado_envio: error ? 'fallido' : 'enviado',
    error,
  }).eq('id', msg.id);

  if (error) {
    await evento('error', 'enviar', { conversacion_id: conv.id, canal: conv.canal, autor: e.autor, error });
    return { ok: false, mensaje_id: msg.id, error };
  }
  await db.from('conversaciones').update({ ultimo_mensaje_en: new Date().toISOString(), resumen: texto.slice(0, 140) }).eq('id', conv.id);
  return { ok: true, mensaje_id: msg.id };
}
