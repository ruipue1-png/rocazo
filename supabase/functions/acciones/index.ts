// Lo que piden las pantallas (y el instalador): enviar, plantillas, probar el agente, salud, equipo, Shopify.
// Las pantallas entran con la sesión de la persona; el instalador con la clave interna.
// deno-lint-ignore-file no-explicit-any
import { cors, db, env, esInterno, json, negocio, telefonoE164 } from '../_compartido/base.ts';
import { enviar } from '../_compartido/enviar.ts';
import { pensar } from '../_compartido/agente.ts';
import { revisar } from '../_compartido/salud.ts';
import { contacto } from '../_compartido/conversaciones.ts';
import * as ycloud from '../_compartido/canales/ycloud.ts';
import * as shopify from '../_compartido/shopify.ts';
import { desdeGraphql, guardarPedido } from '../_compartido/pedidos.ts';

type Persona = { id: string | null; email: string; nombre: string | null; rol: 'dueno' | 'agente' };

async function quienEs(req: Request): Promise<Persona | null> {
  if (esInterno(req)) return { id: null, email: 'instalador', nombre: 'Instalador', rol: 'dueno' };
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data?.user) return null;
  const { data: p } = await db.from('equipo').select('*').eq('user_id', data.user.id).eq('activo', true).maybeSingle();
  return p ? { id: p.id, email: p.email, nombre: p.nombre, rol: p.rol } : null;
}

function claveTemporal(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(b, (x) => letras[x % letras.length]).join('');
}

async function crearAcceso(email: string, nombre: string | null, rol: 'dueno' | 'agente') {
  const correo = email.trim().toLowerCase();
  const clave = claveTemporal();
  const { error } = await db.auth.admin.createUser({ email: correo, password: clave, email_confirm: true, user_metadata: { nombre } });
  const yaExistia = !!error && /already|registered|exists/i.test(error.message);
  if (error && !yaExistia) throw new Error(error.message);
  const { data: fila } = await db.from('equipo').select('id').eq('email', correo).maybeSingle();
  if (fila) await db.from('equipo').update({ nombre, rol, activo: true }).eq('id', fila.id);
  else await db.from('equipo').insert({ email: correo, nombre, rol });
  return { clave_temporal: yaExistia ? null : clave, ya_existia: yaExistia };
}

const ACCIONES: Record<string, (p: any, quien: Persona) => Promise<any>> = {
  async enviar(p, quien) {
    const r = await enviar({ conversacion_id: p.conversacion_id, autor: 'humano', texto: p.texto, meta: { por: quien.nombre ?? quien.email } });
    if (r.ok) await db.from('conversaciones').update({ estado: 'humano', ia_activa: false, no_leidos: 0 }).eq('id', p.conversacion_id);
    return r;
  },

  async enviar_plantilla(p, quien) {
    return await enviar({
      conversacion_id: p.conversacion_id, autor: 'humano', meta: { por: quien.nombre ?? quien.email },
      plantilla: { nombre: p.plantilla, idioma: p.idioma, variables: p.variables ?? [] },
    });
  },

  async sincronizar_plantillas() {
    if (!ycloud.configurado()) return { ok: false, error: 'WhatsApp todavía no está conectado.' };
    const lista = await ycloud.plantillas();
    for (const t of lista) {
      await db.from('plantillas').upsert({ ...t, actualizado: new Date().toISOString() }, { onConflict: 'nombre,idioma' });
    }
    return { ok: true, total: lista.length };
  },

  async probar_agente(p) {
    const n = await negocio();
    const r = await pensar({ n, canal: p.canal ?? 'whatsapp', contacto: null, conversacionId: null, historial: [{ role: 'user', content: String(p.texto ?? '') }] });
    await db.from('registro_ia').insert({
      modelo: r.modelo, tokens_entrada: r.uso.entrada, tokens_salida: r.uso.salida, tokens_cache: r.uso.cache,
      costo_usd: r.uso.costo, herramientas: r.herramientas.map((h) => h.nombre), llamadas: r.llamadas,
      duracion_ms: r.duracion_ms, resultado: 'omitido', error: 'prueba desde Conocimiento',
    });
    return { ok: true, respuesta: r.texto, derivaria: r.derivar, herramientas: r.herramientas, costo_usd: r.uso.costo, modelo: r.modelo, duracion_ms: r.duracion_ms };
  },

  async revisar_salud() {
    return { ok: true, salud: await revisar() };
  },

  async probar_flujo(p) {
    const n = await negocio();
    const tel = telefonoE164(n.numero_prueba, n.codigo_pais);
    if (!tel) return { ok: false, error: 'Primero escribe tu número de prueba en Ajustes.' };
    const c = await contacto({ telefono: tel }, { nombre: 'Prueba', origen: 'prueba' });
    const { data: f } = await db.from('flujos').select('nombre, pasos').eq('id', p.flujo_id).single();
    if (!f) return { ok: false, error: 'Ese flujo no existe.' };
    const { error } = await db.from('flujo_ejecuciones').insert({
      flujo_id: p.flujo_id, contacto_id: c.id, ciclo: `prueba-${Date.now()}`,
      contexto: { prueba: true, carrito_url: n.tienda_url, producto: 'Producto de prueba' },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true, mensaje: `Listo. "${f.nombre}" corre en modo prueba (1 día = 5 segundos) hacia ${tel}. Mira el avance en esta pantalla.` };
  },

  async agregar_persona(p, quien) {
    if (quien.rol !== 'dueno') return { ok: false, error: 'Solo el dueño puede agregar personas.' };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(p.email ?? ''))) return { ok: false, error: 'Ese correo no parece válido.' };
    const r = await crearAcceso(p.email, p.nombre ?? null, p.rol === 'dueno' ? 'dueno' : 'agente');
    return { ok: true, ...r };
  },

  async crear_dueno(p, quien) {
    if (quien.email !== 'instalador') return { ok: false, error: 'Solo el instalador.' };
    const { data: hay } = await db.from('equipo').select('id').eq('rol', 'dueno').limit(1);
    if (hay?.length && !p.forzar) return { ok: true, ya_existia: true };
    return { ok: true, ...(await crearAcceso(p.email, p.nombre ?? null, 'dueno')) };
  },

  async configurar(p, quien) {
    if (quien.email !== 'instalador') return { ok: false, error: 'Solo el instalador.' };
    const permitidos = ['nombre', 'rubro', 'tienda_url', 'dueno_email', 'alerta_correo', 'numero_prueba', 'codigo_pais', 'zona_horaria'];
    const cambios = Object.fromEntries(Object.entries(p.negocio ?? {}).filter(([k, v]) => permitidos.includes(k) && v));
    if (Object.keys(cambios).length) await db.from('negocio').update(cambios).eq('id', 1);
    return { ok: true, cambios: Object.keys(cambios) };
  },

  // ---------- Solo para el instalador y ./probar ----------
  async preparar_reloj(_p, quien) {
    if (quien.email !== 'instalador') return { ok: false, error: 'Solo el instalador.' };
    await db.rpc('guardar_secreto', { p_nombre: 'crm_url', p_valor: env('SUPABASE_URL') });
    await db.rpc('guardar_secreto', { p_nombre: 'crm_clave', p_valor: env('CRM_CLAVE') });
    const { data } = await db.rpc('leer_secreto', { p_nombre: 'crm_url' });
    return { ok: data === env('SUPABASE_URL') };
  },

  async leer_prueba(p, quien) {
    if (quien.email !== 'instalador') return { ok: false, error: 'Solo el instalador.' };
    const filtro = p.telefono ? { telefono: p.telefono } : { web_id: p.web_id };
    const { data: c } = await db.from('contactos').select('*').match(filtro).maybeSingle();
    if (!c) return { ok: true, contacto: null, mensajes: [], pedidos: [] };
    const { data: convs } = await db.from('conversaciones').select('id, canal, estado').eq('contacto_id', c.id);
    const ids = (convs ?? []).map((x: any) => x.id);
    const { data: mensajes } = await db.from('mensajes').select('direccion, autor, texto, estado_envio, error, creado')
      .in('conversacion_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('creado');
    const { data: registro } = await db.from('registro_ia').select('resultado, costo_usd, llamadas, herramientas, duracion_ms, modelo, error')
      .in('conversacion_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('creado', { ascending: false }).limit(1);
    const { data: pedidos } = await db.from('pedidos').select('numero, total, estado_pago').eq('contacto_id', c.id);
    const { data: ejecuciones } = await db.from('flujo_ejecuciones').select('estado, paso_actual, flujo_id').eq('contacto_id', c.id);
    return { ok: true, contacto: c, conversaciones: convs, mensajes, registro: registro?.[0] ?? null, pedidos, ejecuciones };
  },

  async limpiar_prueba(_p, quien) {
    if (quien.email !== 'instalador') return { ok: false, error: 'Solo el instalador.' };
    const { data } = await db.from('contactos').select('id').or('telefono.like.+5690000000%,web_id.like.prueba-%');
    const ids = (data ?? []).map((x: any) => x.id);
    if (ids.length) {
      await db.from('pedidos').delete().in('contacto_id', ids);
      await db.from('carritos').delete().in('contacto_id', ids);
      await db.from('contactos').delete().in('id', ids); // conversaciones y mensajes se van en cascada
    }
    return { ok: true, borrados: ids.length };
  },

  async conectar_shopify(_p, quien) {
    if (quien.rol !== 'dueno') return { ok: false, error: 'Solo el dueño.' };
    if (!shopify.configurado()) return { ok: false, error: 'Faltan SHOPIFY_TIENDA, SHOPIFY_CLIENT_ID o SHOPIFY_CLIENT_SECRET.' };
    const temas = await shopify.crearWebhooks(`${env('SUPABASE_URL')}/functions/v1/shopify`);
    return { ok: temas.every((t) => t.estado === 'ok'), temas };
  },

  async importar_shopify(p, quien) {
    if (quien.rol !== 'dueno') return { ok: false, error: 'Solo el dueño.' };
    const n = await negocio();
    const dias = Math.min(365, Math.max(1, Number(p.dias ?? 90)));
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    const pedidos = await shopify.pedidosDesde(desde, 1000);
    for (const o of pedidos) await guardarPedido(desdeGraphql(o, n.codigo_pais), false); // sin disparar flujos
    return { ok: true, pedidos: pedidos.length, dias };
  },
};

Deno.serve(async (req) => {
  const h = cors(req.headers.get('origin') || '*');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h });
  const quien = await quienEs(req);
  if (!quien) return json({ ok: false, error: 'Tu sesión no es válida o no estás en el equipo.' }, 401, h);
  const p = await req.json().catch(() => ({}));
  const accion = ACCIONES[p.accion];
  if (!accion) return json({ ok: false, error: `No conozco la acción "${p.accion}".` }, 400, h);
  try {
    return json(await accion(p, quien), 200, h);
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message ?? e).slice(0, 400) }, 500, h);
  }
});
