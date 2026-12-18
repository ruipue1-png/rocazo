/* ==========================================================================
   CRM E2E · Modo demo
   Un cliente falso con la misma forma que supabase-js (la parte que usa app.js),
   con datos de ejemplo en memoria. Sirve para grabar la clase y para probar
   las pantallas sin base de datos.

   Expone: window.CrmDemo.crearCliente() → cliente con
     auth.getSession / signInWithPassword / signOut / updateUser / onAuthStateChange
     from(tabla).select / insert / update / delete
       .eq / neq / gt / gte / lt / lte / in / is / ilike / or / order / limit / single / maybeSingle
     rpc('resumen_panel')
     channel(nombre).on('postgres_changes', filtro, cb).subscribe(cb) · removeChannel(canal)
     motor(accion, params)  ← reemplaza el POST a la función "acciones"

   Nada de esto toca la red. Los datos se pierden al recargar.
   ========================================================================== */
(function () {
  'use strict';

  function crearCliente() {
    const T0 = Date.now();
    const MIN = 60000;
    const DIA = 1440;
    const hace = (min) => new Date(T0 - min * MIN).toISOString();
    const dentroDe = (min) => new Date(T0 + min * MIN).toISOString();
    const ahora = () => new Date().toISOString();
    const copiar = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
    let secuencia = 0;
    const nuevoId = (prefijo) => `${prefijo || 'id'}-${Date.now().toString(36)}-${(++secuencia).toString(36)}`;

    /* ----------------------------------------------------------------------
       Datos de ejemplo: "Tienda Aurora", cosmética natural (ficticia)
       ---------------------------------------------------------------------- */

    const USUARIO = { id: 'u-camila', email: 'camila@tienda-aurora.example' };

    const PRODUCTOS = {
      serum: { titulo: 'Sérum de Rosa Mosqueta 30 ml', precio: 18990 },
      crema: { titulo: 'Crema Hidratante de Caléndula 50 g', precio: 14990 },
      jabon: { titulo: 'Jabón de Avena y Miel', precio: 5990 },
      balsamo: { titulo: 'Bálsamo Labial de Karité', precio: 4990 },
      solar: { titulo: 'Protector Solar Mineral FPS 50', precio: 16990 },
      jojoba: { titulo: 'Aceite de Jojoba 100 % puro', precio: 12990 },
      kit: { titulo: 'Kit Rutina Glow', precio: 39990 },
    };
    const item = (k, cantidad) => ({ titulo: PRODUCTOS[k].titulo, cantidad: cantidad || 1, precio: PRODUCTOS[k].precio });

    const db = {
      negocio: [{
        id: 1,
        nombre: 'Tienda Aurora',
        rubro: 'Cosmética natural',
        tienda_url: 'https://tienda-aurora.example',
        dueno_email: USUARIO.email,
        codigo_pais: '56',
        tono: 'Cercana, cálida y clara. Trato de tú. Sin emojis de más.',
        horario_atencion: { dias: [1, 2, 3, 4, 5, 6], desde: '09:00', hasta: '20:00' },
        zona_horaria: 'America/Santiago',
        modelo_ia: 'anthropic/claude-haiku-5.5',
        esfuerzo_ia: 'low',
        prompt_base: 'Eres la persona que atiende los mensajes de Tienda Aurora, una marca chilena de cosmética natural. Tu trabajo es resolver dudas, ayudar a elegir según el tipo de piel y cerrar la venta con un link de carrito.\nAntes de dar un precio, un stock o un link, usa buscar_producto. Para el estado de un pedido, usa consultar_pedido.\nSi no sabes algo con certeza, no lo inventes: usa derivar_a_humano.',
        ia_activa: true,
        numero_prueba: '+56900000001',
        modo_prueba: false,
        alerta_correo: USUARIO.email,
        latidos: {},
        salud: {
          revisado: hace(9),
          saldo_openrouter: 7.8,
          revisiones: [
            { clave: 'entrantes', nombre: 'Mensajes que llegan', estado: 'verde', detalle: 'Hace 3 minutos. Los mensajes están llegando.' },
            { clave: 'saldo_ia', nombre: 'Saldo de la IA', estado: 'amarillo', detalle: 'US$ 7.80 disponibles en OpenRouter. Bajo US$ 5 se pone rojo: recarga o activa la recarga automática.' },
            { clave: 'reloj', nombre: 'Reloj de flujos', estado: 'verde', detalle: 'Último latido hace 1 min.' },
            { clave: 'envios', nombre: 'Envíos', estado: 'verde', detalle: '0 envíos fallidos en la última hora.' },
            { clave: 'mudos', nombre: 'Respuestas de la IA', estado: 'verde', detalle: '1 de 64 turnos sin respuesta en 24 h (1.6 %).' },
            { clave: 'base', nombre: 'Espacio de la base', estado: 'verde', detalle: '42 MB usados (el plan gratis trae 500 MB).' },
            { clave: 'saldo_whatsapp', nombre: 'Saldo de WhatsApp', estado: 'verde', detalle: 'US$ 18.40 en YCloud.' },
          ],
        },
        creado: hace(DIA * 60),
        actualizado: hace(DIA * 2),
      }],

      equipo: [
        { id: 'e-camila', email: USUARIO.email, user_id: USUARIO.id, nombre: 'Camila Reyes', rol: 'dueno', activo: true, creado: hace(DIA * 60) },
        { id: 'e-matias', email: 'matias@tienda-aurora.example', user_id: 'u-matias', nombre: 'Matías Silva', rol: 'agente', activo: true, creado: hace(DIA * 30) },
        { id: 'e-fernanda', email: 'fernanda.lagos@example.com', user_id: null, nombre: 'Fernanda Lagos', rol: 'agente', activo: true, creado: hace(DIA * 2) },
      ],

      contactos: [
        { id: 'c-javiera', nombre: 'Javiera Muñoz', telefono: '+56900000101', email: 'javiera.munoz@example.com', shopify_id: '7001', origen: 'whatsapp', etiquetas: ['piel mixta', 'recompra'], notas: 'Prefiere que le escriban en la tarde. Usa el sérum de noche.', n_pedidos: 2, total_compras: 52970, ultima_compra: hace(DIA * 26), baja: false, creado: hace(DIA * 61) },
        { id: 'c-felipe', nombre: 'Felipe Rojas', telefono: '+56900000108', email: 'felipe.rojas.v@example.com', shopify_id: '7002', origen: 'shopify', etiquetas: ['reclamo'], notas: 'El kit es regalo: lo necesita antes del viernes.', n_pedidos: 1, total_compras: 39990, ultima_compra: hace(DIA * 6), baja: false, creado: hace(DIA * 6) },
        { id: 'c-catalina', nombre: 'Catalina Soto', telefono: '+56900000105', email: 'cata.soto@example.com', shopify_id: '7003', origen: 'shopify', etiquetas: ['vip'], notas: null, n_pedidos: 3, total_compras: 113960, ultima_compra: hace(DIA * 31), baja: false, creado: hace(DIA * 125) },
        { id: 'c-ignacio', nombre: 'Ignacio Pérez', telefono: '+56900000104', email: null, shopify_id: null, origen: 'whatsapp', etiquetas: [], notas: null, n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: hace(130) },
        { id: 'c-valentina', nombre: 'Valentina Fuentes', telefono: null, email: 'vale.fuentes@example.com', shopify_id: '7005', origen: 'correo', etiquetas: ['cambio'], notas: null, n_pedidos: 1, total_compras: 18990, ultima_compra: hace(DIA * 12), baja: false, creado: hace(DIA * 12) },
        { id: 'c-visitante', nombre: null, telefono: null, email: null, web_id: '3f1c2b9a-demo-4c8e-9a51-visitante001', shopify_id: null, origen: 'web', etiquetas: [], notas: null, n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: hace(17) },
        { id: 'c-martina', nombre: 'Martina Herrera', telefono: null, email: null, meli_id: 'MLC-88123401', shopify_id: null, origen: 'meli', etiquetas: [], notas: null, n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: hace(50) },
        { id: 'c-diego', nombre: 'Diego Castillo', telefono: '+56900000102', email: 'diego.castillo@example.com', shopify_id: '7008', origen: 'shopify', etiquetas: [], notas: null, n_pedidos: 3, total_compras: 61960, ultima_compra: hace(DIA * 45), baja: false, creado: hace(DIA * 102) },
        { id: 'c-constanza', nombre: 'Constanza Vidal', telefono: '+56900000103', email: 'coni.vidal@example.com', shopify_id: '7009', origen: 'web', etiquetas: ['carrito'], notas: null, n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: hace(200) },
        { id: 'c-sofia', nombre: 'Sofía Araya', telefono: '+56900000106', email: 'sofi.araya@example.com', shopify_id: '7010', origen: 'shopify', etiquetas: [], notas: null, n_pedidos: 1, total_compras: 14990, ultima_compra: hace(DIA * 90), baja: true, baja_motivo: 'Pidió no recibir más mensajes', baja_en: hace(DIA * 40), creado: hace(DIA * 92) },
        { id: 'c-tomas', nombre: 'Tomás Lagos', telefono: '+56900000107', email: 'tomas.lagos@example.com', shopify_id: '7011', origen: 'shopify', etiquetas: ['fiel'], notas: 'Compra cada mes el sérum + bálsamo.', n_pedidos: 4, total_compras: 119920, ultima_compra: hace(DIA * 9), baja: false, creado: hace(DIA * 130) },
        { id: 'c-prueba', nombre: 'Camila (prueba)', telefono: '+56900000001', email: null, shopify_id: null, origen: 'whatsapp', etiquetas: ['prueba'], notas: 'Número de prueba del negocio.', n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: hace(DIA * 3) },
      ],

      conversaciones: [],
      mensajes: [],

      pedidos: [
        { id: 'p-1019', contacto_id: 'c-javiera', shopify_id: '5001019', numero: '1019', total: 18990, moneda: 'CLP', productos: [item('serum')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 56), creado_en_shopify: hace(DIA * 58) },
        { id: 'p-1037', contacto_id: 'c-javiera', shopify_id: '5001037', numero: '1037', total: 33980, moneda: 'CLP', productos: [item('serum'), item('crema')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 23), creado_en_shopify: hace(DIA * 26) },
        { id: 'p-1043', contacto_id: 'c-felipe', shopify_id: '5001043', numero: '1043', total: 39990, moneda: 'CLP', productos: [item('kit')], estado_pago: 'paid', estado_envio: 'in_transit', seguimiento_url: 'https://www.starken.cl/seguimiento', entregado_en: null, creado_en_shopify: hace(DIA * 6) },
        { id: 'p-1002', contacto_id: 'c-catalina', shopify_id: '5001002', numero: '1002', total: 39990, moneda: 'CLP', productos: [item('kit')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 118), creado_en_shopify: hace(DIA * 120) },
        { id: 'p-1015', contacto_id: 'c-catalina', shopify_id: '5001015', numero: '1015', total: 33980, moneda: 'CLP', productos: [item('serum'), item('crema')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 72), creado_en_shopify: hace(DIA * 75) },
        { id: 'p-1030', contacto_id: 'c-catalina', shopify_id: '5001030', numero: '1030', total: 39990, moneda: 'CLP', productos: [item('kit')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 28), creado_en_shopify: hace(DIA * 31) },
        { id: 'p-1040', contacto_id: 'c-valentina', shopify_id: '5001040', numero: '1040', total: 18990, moneda: 'CLP', productos: [item('serum')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 9), creado_en_shopify: hace(DIA * 12) },
        { id: 'p-1008', contacto_id: 'c-diego', shopify_id: '5001008', numero: '1008', total: 16990, moneda: 'CLP', productos: [item('solar')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 98), creado_en_shopify: hace(DIA * 100) },
        { id: 'p-1022', contacto_id: 'c-diego', shopify_id: '5001022', numero: '1022', total: 14990, moneda: 'CLP', productos: [item('crema')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 67), creado_en_shopify: hace(DIA * 70) },
        { id: 'p-1034', contacto_id: 'c-diego', shopify_id: '5001034', numero: '1034', total: 29980, moneda: 'CLP', productos: [item('jojoba'), item('crema')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 43), creado_en_shopify: hace(DIA * 45) },
        { id: 'p-1012', contacto_id: 'c-sofia', shopify_id: '5001012', numero: '1012', total: 14990, moneda: 'CLP', productos: [item('crema')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 88), creado_en_shopify: hace(DIA * 90) },
        { id: 'p-1005', contacto_id: 'c-tomas', shopify_id: '5001005', numero: '1005', total: 29980, moneda: 'CLP', productos: [item('serum'), item('balsamo'), item('jabon')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 98), creado_en_shopify: hace(DIA * 100) },
        { id: 'p-1018', contacto_id: 'c-tomas', shopify_id: '5001018', numero: '1018', total: 29980, moneda: 'CLP', productos: [item('serum'), item('balsamo'), item('jabon')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 65), creado_en_shopify: hace(DIA * 67) },
        { id: 'p-1028', contacto_id: 'c-tomas', shopify_id: '5001028', numero: '1028', total: 29980, moneda: 'CLP', productos: [item('serum'), item('balsamo'), item('jabon')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 36), creado_en_shopify: hace(DIA * 38) },
        { id: 'p-1041', contacto_id: 'c-tomas', shopify_id: '5001041', numero: '1041', total: 29980, moneda: 'CLP', productos: [item('serum'), item('balsamo'), item('jabon')], estado_pago: 'paid', estado_envio: 'fulfilled', entregado_en: hace(DIA * 6), creado_en_shopify: hace(DIA * 9) },
      ],

      carritos: [
        { id: 'k-constanza', contacto_id: 'c-constanza', shopify_checkout_id: 'chk-90311', url_recuperacion: 'https://tienda-aurora.example/checkouts/demo/recover', total: 33980, moneda: 'CLP', productos: [item('serum'), item('crema')], actualizado_en_shopify: hace(185), abandonado: true, recuperado: false, creado: hace(190) },
      ],

      conocimiento: [
        { id: 'k-envios', titulo: 'Envíos', siempre: true, activo: true, contenido: 'Despachamos a todo Chile con Starken y Chilexpress.\n- Santiago: 1 a 2 días hábiles.\n- Regiones: 2 a 5 días hábiles. Punta Arenas y Coyhaique: 4 a 6.\n- Envío gratis desde $30.000.\nEl número de seguimiento llega por correo apenas sale el pedido.', creado: hace(DIA * 60), actualizado: hace(DIA * 5) },
        { id: 'k-cambios', titulo: 'Cambios y devoluciones', siempre: true, activo: true, contenido: 'Hay 30 días desde que llega el pedido para cambiar o devolver.\n- El producto tiene que venir sellado, sin uso.\n- Si el producto llegó malo, el envío lo pagamos nosotros. Si es un cambio de opinión, lo paga el cliente.\n- Se pide respondiendo el correo del pedido o por WhatsApp con el número de pedido.', creado: hace(DIA * 60), actualizado: hace(DIA * 20) },
        { id: 'k-rutinas', titulo: 'Guía de rutinas por tipo de piel', siempre: false, activo: true, contenido: 'Piel seca: limpieza con Jabón de Avena y Miel, Crema de Caléndula mañana y noche, Aceite de Jojoba 2 veces por semana.\nPiel mixta: Sérum de Rosa Mosqueta de noche (3 a 4 gotas), Crema de Caléndula de día solo en mejillas.\nPiel sensible: Jabón de Avena y Miel, Crema de Caléndula. Evitar exfoliar más de una vez por semana.\nTodas: Protector Solar Mineral FPS 50 cada mañana, también en invierno.\nNo prometemos resultados: cada piel es distinta. Si hay una condición médica, recomendar ir al dermatólogo.', creado: hace(DIA * 40), actualizado: hace(DIA * 12) },
      ],

      plantillas: [
        { id: 'pl-1', nombre: 'bienvenida', idioma: 'es', categoria: 'MARKETING', estado: 'aprobada', variables: 1, cuerpo: 'Hola {{1}}, gracias por escribirle a Tienda Aurora. Si quieres te ayudo a armar tu rutina: cuéntame tu tipo de piel y te recomiendo por dónde partir.', actualizado: hace(60) },
        { id: 'pl-2', nombre: 'carrito_abandonado', idioma: 'es', categoria: 'MARKETING', estado: 'APPROVED', variables: 2, cuerpo: 'Hola {{1}}, vimos que dejaste productos en tu carrito. Te lo guardamos aquí: {{2}}\nSi tienes alguna duda, responde este mensaje.', actualizado: hace(60) },
        { id: 'pl-3', nombre: 'postventa', idioma: 'es', categoria: 'UTILITY', estado: 'aprobada', variables: 2, cuerpo: 'Hola {{1}}, ¿cómo te llegó tu {{2}}? Si algo no está bien, responde este mensaje y lo vemos al tiro.', actualizado: hace(60) },
        { id: 'pl-4', nombre: 'recompra', idioma: 'es', categoria: 'MARKETING', estado: 'aprobada', variables: 2, cuerpo: 'Hola {{1}}, ya llevas casi un mes con tu {{2}}. Si se te está acabando, responde «quiero» y te dejamos el carrito listo para reponerlo.', actualizado: hace(60) },
        { id: 'pl-5', nombre: 'recompra_2', idioma: 'es', categoria: 'MARKETING', estado: 'pendiente', variables: 2, cuerpo: 'Hola {{1}}, ¿cómo vas con tu {{2}}? Te guardamos el envío gratis por 48 horas si lo repones hoy.', actualizado: hace(60) },
        { id: 'pl-6', nombre: 'seguimiento_pedido', idioma: 'es', categoria: 'UTILITY', estado: 'aprobada', variables: 3, cuerpo: 'Hola {{1}}, tu pedido #{{2}} va en camino. Puedes seguirlo aquí: {{3}}', actualizado: hace(60) },
      ],

      flujos: [
        { id: 'f-bienvenida', clave: 'bienvenida', nombre: 'Bienvenida', descripcion: 'A quien deja sus datos en la web y todavía no compra.', disparador: 'lead_nuevo',
          pasos: [{ tipo: 'enviar_plantilla', plantilla: 'bienvenida', variables: ['{nombre}'] }, { tipo: 'esperar', dias: 2 }, { tipo: 'condicion', si: 'compro', entonces: 'fin' }, { tipo: 'enviar_plantilla', plantilla: 'bienvenida_recordatorio', variables: ['{nombre}'] }],
          salir_si: ['compra', 'baja'], activo: false, max_por_hora: 60, solo_en_horario: true, creado: hace(DIA * 60 + 4), actualizado: hace(DIA * 60) },
        { id: 'f-carrito', clave: 'carrito', nombre: 'Carrito abandonado', descripcion: 'Checkout sin pedido después de 60 minutos.', disparador: 'carrito_abandonado',
          pasos: [{ tipo: 'esperar', horas: 1 }, { tipo: 'enviar_plantilla', plantilla: 'carrito_abandonado', variables: ['{nombre}', '{carrito_url}'] }, { tipo: 'esperar', horas: 23 }, { tipo: 'enviar_plantilla', plantilla: 'carrito_abandonado_2', variables: ['{nombre}', '{carrito_url}'] }],
          salir_si: ['compra', 'baja'], activo: true, max_por_hora: 60, solo_en_horario: true, creado: hace(DIA * 60 + 3), actualizado: hace(DIA * 10) },
        { id: 'f-postventa', clave: 'postventa', nombre: 'Postventa', descripcion: 'Tres días después de la entrega: ¿llegó bien?', disparador: 'pedido_entregado',
          pasos: [{ tipo: 'esperar', dias: 3 }, { tipo: 'enviar_plantilla', plantilla: 'postventa', variables: ['{nombre}', '{producto}'] }],
          salir_si: ['baja'], activo: false, max_por_hora: 60, solo_en_horario: true, creado: hace(DIA * 60 + 2), actualizado: hace(DIA * 60) },
        { id: 'f-recompra', clave: 'recompra', nombre: 'Recompra', descripcion: 'Antes de que se acabe el producto: día 24 y día 30 desde la entrega.', disparador: 'pedido_entregado',
          pasos: [{ tipo: 'esperar', dias: 24 }, { tipo: 'condicion', si: 'compro', entonces: 'fin' }, { tipo: 'enviar_plantilla', plantilla: 'recompra', variables: ['{nombre}', '{producto}'] }, { tipo: 'esperar', dias: 6 }, { tipo: 'condicion', si: 'compro', entonces: 'fin' }, { tipo: 'enviar_plantilla', plantilla: 'recompra_2', variables: ['{nombre}', '{producto}'] }],
          salir_si: ['compra', 'baja'], activo: true, max_por_hora: 60, solo_en_horario: true, creado: hace(DIA * 60 + 1), actualizado: hace(DIA * 8) },
      ],

      flujo_ejecuciones: [
        { id: 'x-1', flujo_id: 'f-recompra', contacto_id: 'c-javiera', ciclo: 'p-1037', paso_actual: 0, proximo_en: dentroDe(DIA), estado: 'activa', creado: hace(DIA * 23) },
        { id: 'x-2', flujo_id: 'f-recompra', contacto_id: 'c-catalina', ciclo: 'p-1030', paso_actual: 3, proximo_en: dentroDe(DIA * 2), estado: 'activa', creado: hace(DIA * 28) },
        { id: 'x-3', flujo_id: 'f-recompra', contacto_id: 'c-valentina', ciclo: 'p-1040', paso_actual: 0, proximo_en: dentroDe(DIA * 15), estado: 'activa', creado: hace(DIA * 9) },
        { id: 'x-4', flujo_id: 'f-recompra', contacto_id: 'c-tomas', ciclo: 'p-1041', paso_actual: 0, proximo_en: dentroDe(DIA * 18), estado: 'activa', creado: hace(DIA * 6) },
        { id: 'x-5', flujo_id: 'f-recompra', contacto_id: 'c-diego', ciclo: 'p-1034', paso_actual: 6, proximo_en: hace(DIA * 13), estado: 'terminada', creado: hace(DIA * 43) },
        { id: 'x-6', flujo_id: 'f-carrito', contacto_id: 'c-constanza', ciclo: 'chk-90311', paso_actual: 2, proximo_en: dentroDe(20 * 60), estado: 'activa', creado: hace(130) },
      ],

      registro_ia: [],
      eventos_sistema: [],
    };

    // --- Conversaciones y mensajes de ejemplo ---
    function conv(id, contacto, canal, datos) {
      db.conversaciones.push(Object.assign({
        id, contacto_id: contacto, canal, estado: 'ia', ia_activa: true, asignada_a: null,
        ultimo_mensaje_en: null, ultimo_entrante_en: null, ventana_hasta: null, no_leidos: 0, hilo_externo: null, resumen: null,
        creado: hace(DIA * 3), actualizado: hace(1),
      }, datos));
    }
    function msg(convId, minutos, autor, texto, extra) {
      const c = db.conversaciones.find((x) => x.id === convId);
      db.mensajes.push(Object.assign({
        id: nuevoId('m'), conversacion_id: convId, canal: c.canal,
        direccion: autor === 'cliente' ? 'entra' : 'sale', autor, tipo: 'texto', texto,
        media_url: null, plantilla: null, id_externo: null,
        estado_envio: autor === 'cliente' || autor === 'sistema' ? null : 'leido', error: null, meta: {}, creado: hace(minutos),
      }, extra || {}));
    }
    const CAMILA = { por: 'Camila Reyes' };

    conv('v-javiera', 'c-javiera', 'whatsapp', { ultimo_mensaje_en: hace(3), ultimo_entrante_en: hace(3), ventana_hasta: dentroDe(DIA - 3), no_leidos: 2, resumen: 'Pregunta si el sérum de rosa mosqueta sirve para piel mixta y cuánto le dura.' });
    msg('v-javiera', 9, 'cliente', 'Hola! una consulta');
    msg('v-javiera', 9, 'cliente', 'el sérum de rosa mosqueta sirve pa piel mixta? me salen hartos granitos en la frente');
    msg('v-javiera', 8, 'ia', '¡Hola Javiera! Sí, el Sérum de Rosa Mosqueta funciona bien en piel mixta: es liviano y se absorbe rápido. Te conviene usarlo de noche, 3 a 4 gotas. ¿Quieres que te arme el carrito?');
    msg('v-javiera', 4, 'cliente', 'y cuánto me dura el frasco más o menos?');
    msg('v-javiera', 3, 'cliente', 'lo uso todos los días');

    conv('v-felipe', 'c-felipe', 'whatsapp', { estado: 'humano', ia_activa: false, asignada_a: 'e-camila', ultimo_mensaje_en: hace(22), ultimo_entrante_en: hace(60), ventana_hasta: dentroDe(DIA - 60), resumen: 'Reclama que el pedido #1043 no le ha llegado. Es un regalo para el viernes.' });
    msg('v-felipe', 64, 'cliente', 'hola, compré el kit glow el lunes y todavía no me llega nada');
    msg('v-felipe', 63, 'ia', 'Hola Felipe, lamento la demora. Veo tu pedido #1043: salió el miércoles con Starken y aparece en tránsito. ¿Quieres que te atienda una persona del equipo?');
    msg('v-felipe', 60, 'cliente', 'sí porfa, lo necesito para el viernes, es un regalo');
    msg('v-felipe', 60, 'sistema', 'La IA derivó la conversación a una persona y se apagó en este chat.', { direccion: 'sale' });
    msg('v-felipe', 22, 'humano', 'Hola Felipe, soy Camila de Aurora. Hablé con Starken: tu pedido llega mañana antes de las 14:00. Te dejo el seguimiento: https://www.starken.cl/seguimiento', { meta: CAMILA });

    conv('v-catalina', 'c-catalina', 'whatsapp', { ultimo_mensaje_en: hace(DIA * 3 - 30), ultimo_entrante_en: hace(DIA * 3), ventana_hasta: hace(DIA * 2), resumen: 'Preguntó por el protector solar mineral. Dijo que lo vería después.' });
    msg('v-catalina', DIA * 3 + 5, 'cliente', 'Hola! tienen el protector solar mineral de vuelta?');
    msg('v-catalina', DIA * 3 + 4, 'ia', '¡Hola Catalina! Sí, el Protector Solar Mineral FPS 50 volvió esta semana. Está a $16.990. ¿Te lo agrego al carrito?');
    msg('v-catalina', DIA * 3, 'cliente', 'ya, lo veo después y te aviso');
    msg('v-catalina', DIA * 3 - 30, 'ia', '¡Perfecto! Aquí estoy cuando quieras.');

    conv('v-ignacio', 'c-ignacio', 'whatsapp', { ultimo_mensaje_en: hace(129), ultimo_entrante_en: hace(130), ventana_hasta: dentroDe(DIA - 130), resumen: 'Pregunta por envíos a Punta Arenas. La respuesta de la IA no se pudo entregar.' });
    msg('v-ignacio', 130, 'cliente', 'hola, hacen envíos a Punta Arenas?');
    msg('v-ignacio', 129, 'ia', '¡Hola Ignacio! Sí, despachamos a Punta Arenas con Chilexpress: llega en 4 a 6 días hábiles. ¿Te ayudo a elegir algo?', { estado_envio: 'fallido', error: 'Meta no pudo entregar el mensaje (131026): el número no está recibiendo mensajes de empresas.' });

    conv('v-valentina', 'c-valentina', 'correo', { ultimo_mensaje_en: hace(12), ultimo_entrante_en: hace(12), no_leidos: 1, hilo_externo: 'gmail-hilo-demo', resumen: 'Quiere cambiar el sérum (sin abrir) por la crema de caléndula. Pedido #1040.' });
    msg('v-valentina', 40, 'cliente', 'Hola:\n\nHace unos días compré el sérum de rosa mosqueta, pero me di cuenta de que lo que necesitaba era la crema de caléndula. ¿Puedo cambiarlo? No lo he abierto.\n\nSaludos,\nValentina');
    msg('v-valentina', 39, 'ia', 'Hola Valentina:\n\nSí, puedes cambiarlo: tienes 30 días desde que lo recibiste y tiene que venir sellado. Responde este correo con tu número de pedido y te enviamos la etiqueta para devolverlo.\n\nUn abrazo,\nEquipo Aurora', { estado_envio: 'enviado' });
    msg('v-valentina', 12, 'cliente', 'Perfecto, es el #1040. ¡Gracias!');

    conv('v-visitante', 'c-visitante', 'web', { ultimo_mensaje_en: hace(15), ultimo_entrante_en: hace(15), resumen: 'Visitante pregunta por envíos a Concepción y un jabón para piel sensible.' });
    msg('v-visitante', 17, 'cliente', 'hola cuanto demora el envio a concepcion?');
    msg('v-visitante', 17, 'ia', '¡Hola! A Concepción llega en 2 a 4 días hábiles, y sobre $30.000 el envío es gratis. ¿Buscas algún producto en especial?', { estado_envio: 'enviado' });
    msg('v-visitante', 15, 'cliente', 'el jabón de avena, para mi hija que tiene la piel sensible');
    msg('v-visitante', 15, 'ia', 'El Jabón de Avena y Miel es suave y sin perfume: va bien con piel sensible. Está a $5.990. Te dejo el link: https://tienda-aurora.example/products/jabon-avena-miel', { estado_envio: 'enviado' });

    conv('v-martina', 'c-martina', 'meli', { ultimo_mensaje_en: hace(20), ultimo_entrante_en: hace(20), no_leidos: 1, hilo_externo: 'MLC1234567890', resumen: 'Pregunta en la publicación del Aceite de Jojoba si sirve para piel sensible y si hacen factura.' });
    msg('v-martina', 50, 'cliente', 'Hola, ¿sirve para piel sensible? ¿Viene sellado?');
    msg('v-martina', 49, 'ia', '¡Hola! Sí, el Aceite de Jojoba 100 % puro va bien con piel sensible y viene sellado de fábrica. Saludos, Tienda Aurora.', { estado_envio: 'enviado' });
    msg('v-martina', 20, 'cliente', '¿Y hacen factura?');

    conv('v-diego', 'c-diego', 'whatsapp', { estado: 'cerrada', ultimo_mensaje_en: hace(DIA * 2), ultimo_entrante_en: hace(DIA * 2 + 2), ventana_hasta: hace(DIA), resumen: 'Confirmó que le llegó el pedido. Resuelto.' });
    msg('v-diego', DIA * 2 + 2, 'cliente', 'hola, me llegó el pedido, todo bien! gracias');
    msg('v-diego', DIA * 2, 'ia', '¡Qué buena noticia, Diego! Gracias por contarnos. Que lo disfrutes.');

    conv('v-constanza', 'c-constanza', 'web', { ultimo_mensaje_en: hace(185), ultimo_entrante_en: hace(185), resumen: 'Armó un carrito con sérum y crema ($33.980). Dijo que paga en la noche.' });
    msg('v-constanza', 190, 'cliente', 'quiero el sérum y la crema de caléndula, cómo compro?');
    msg('v-constanza', 189, 'ia', '¡Buena elección! Te dejo el carrito listo con los dos productos ($33.980, con envío gratis): https://tienda-aurora.example/cart/4471:1,4480:1', { estado_envio: 'enviado' });
    msg('v-constanza', 185, 'cliente', 'gracias!! lo pago en la noche');

    conv('v-prueba', 'c-prueba', 'whatsapp', { ultimo_mensaje_en: hace(DIA + 40), ultimo_entrante_en: hace(DIA + 41), ventana_hasta: hace(40), resumen: 'Prueba del flujo de recompra con el número del dueño.' });
    msg('v-prueba', DIA + 45, 'flujo', 'Hola Camila, ya llevas casi un mes con tu Sérum de Rosa Mosqueta 30 ml. Si se te está acabando, responde «quiero» y te dejamos el carrito listo para reponerlo.', { tipo: 'plantilla', plantilla: 'recompra' });
    msg('v-prueba', DIA + 41, 'cliente', 'quiero');
    msg('v-prueba', DIA + 40, 'ia', '¡Genial! Te dejo el carrito listo: https://tienda-aurora.example/cart/4471:1');

    /* ----------------------------------------------------------------------
       Motor de consultas (imita supabase-js / PostgREST)
       ---------------------------------------------------------------------- */

    const CON_ACTUALIZADO = new Set(['negocio', 'contactos', 'conversaciones', 'pedidos', 'conocimiento', 'flujos', 'flujo_ejecuciones']);
    const FK = { contactos: 'contacto_id', flujos: 'flujo_id', conversaciones: 'conversacion_id' };
    const DEFECTOS = {
      conocimiento: () => ({ contenido: '', siempre: true, activo: true }),
      equipo: () => ({ rol: 'agente', activo: true, user_id: null, nombre: null }),
      contactos: () => ({ etiquetas: [], n_pedidos: 0, total_compras: 0, baja: false }),
      conversaciones: () => ({ estado: 'ia', ia_activa: true, no_leidos: 0 }),
    };

    function error(mensaje, codigo) { const e = new Error(mensaje); e.code = codigo; return e; }
    function esFechaIso(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v); }
    function igual(a, b) {
      if (a === b) return true;
      if (a == null || b == null) return false;
      return String(a) === String(b);
    }
    function comparar(a, b) {
      if (esFechaIso(a) && esFechaIso(b)) return Date.parse(a) - Date.parse(b);
      if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
      if (typeof a === 'boolean' || typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
      return String(a).localeCompare(String(b), 'es');
    }
    function patronARegex(patron) {
      const p = String(patron).replace(/^"(.*)"$/, '$1');
      const cuerpo = p.split('').map((ch) => {
        if (ch === '%' || ch === '*') return '.*';
        if (ch === '_') return '.';
        return ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
      }).join('');
      return new RegExp('^' + cuerpo + '$', 'i');
    }
    function parsearOr(expr) {
      const partes = [];
      let actual = '';
      let comillas = false;
      let nivel = 0;
      for (const ch of String(expr)) {
        if (ch === '"') comillas = !comillas;
        if (!comillas && ch === '(') nivel++;
        if (!comillas && ch === ')') nivel--;
        if (ch === ',' && !comillas && nivel === 0) { partes.push(actual); actual = ''; } else actual += ch;
      }
      if (actual) partes.push(actual);
      return partes.map((p) => {
        const m = p.trim().match(/^(\w+)\.(\w+)\.(.*)$/);
        if (!m) return () => false;
        const col = m[1];
        const op = m[2];
        const valor = m[3].replace(/^"(.*)"$/, '$1');
        if (op === 'ilike' || op === 'like') { const re = patronARegex(valor); return (r) => re.test(String(r[col] == null ? '' : r[col])); }
        if (op === 'eq') return (r) => igual(r[col], valor);
        if (op === 'is') return (r) => (valor === 'null' ? r[col] == null : String(r[col]) === valor);
        return () => false;
      });
    }
    function ordenar(filas, ordenes) {
      if (!ordenes.length) return filas;
      return filas.slice().sort((a, b) => {
        for (const o of ordenes) {
          const va = a[o.col];
          const vb = b[o.col];
          const na = va == null;
          const nb = vb == null;
          if (na && nb) continue;
          if (na || nb) return (na ? -1 : 1) * (o.nullsFirst ? 1 : -1);
          const c = comparar(va, vb);
          if (c !== 0) return o.asc ? c : -c;
        }
        return 0;
      });
    }
    function embeber(fila, cols) {
      const re = /(\w+)\s*\(/g;
      let m;
      while ((m = re.exec(String(cols || '')))) {
        const rel = m[1];
        const fk = FK[rel];
        if (fk && fk in fila) {
          const otro = (db[rel] || []).find((r) => r.id === fila[fk]);
          fila[rel] = otro ? copiar(otro) : null;
        }
      }
      return fila;
    }
    function prepararInsert(tabla, datos) {
      const fila = Object.assign({ id: nuevoId(tabla.slice(0, 3)), creado: ahora() }, DEFECTOS[tabla] ? DEFECTOS[tabla]() : {}, copiar(datos));
      if (CON_ACTUALIZADO.has(tabla)) fila.actualizado = ahora();
      if (tabla === 'equipo') {
        fila.email = String(fila.email || '').trim().toLowerCase();
        if (db.equipo.some((m) => m.email === fila.email)) throw error('duplicate key value violates unique constraint "equipo_email_key"', '23505');
      }
      return fila;
    }

    class Consulta {
      constructor(tabla) {
        this.tabla = tabla;
        this.op = 'select';
        this.cols = '*';
        this.conCount = false;
        this.filtros = [];
        this.ordenes = [];
        this.lim = null;
        this.modo = null;
        this.datos = null;
        this.devolver = false;
      }
      select(cols, opciones) {
        if (this.op === 'select') { this.cols = cols || '*'; this.conCount = !!(opciones && opciones.count); } else { this.devolver = true; this.cols = cols || '*'; }
        return this;
      }
      insert(v) { this.op = 'insert'; this.datos = v; return this; }
      update(v) { this.op = 'update'; this.datos = v; return this; }
      delete() { this.op = 'delete'; return this; }
      eq(c, v) { this.filtros.push((r) => igual(r[c], v)); return this; }
      neq(c, v) { this.filtros.push((r) => !igual(r[c], v)); return this; }
      gt(c, v) { this.filtros.push((r) => r[c] != null && comparar(r[c], v) > 0); return this; }
      gte(c, v) { this.filtros.push((r) => r[c] != null && comparar(r[c], v) >= 0); return this; }
      lt(c, v) { this.filtros.push((r) => r[c] != null && comparar(r[c], v) < 0); return this; }
      lte(c, v) { this.filtros.push((r) => r[c] != null && comparar(r[c], v) <= 0); return this; }
      in(c, lista) { this.filtros.push((r) => (lista || []).some((v) => igual(r[c], v))); return this; }
      is(c, v) { this.filtros.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
      ilike(c, patron) { const re = patronARegex(patron); this.filtros.push((r) => re.test(String(r[c] == null ? '' : r[c]))); return this; }
      or(expr) { const conds = parsearOr(expr); this.filtros.push((r) => conds.some((f) => f(r))); return this; }
      order(col, op) {
        const asc = !op || op.ascending !== false;
        const nullsFirst = op && 'nullsFirst' in op ? !!op.nullsFirst : !asc;
        this.ordenes.push({ col, asc, nullsFirst });
        return this;
      }
      limit(n) { this.lim = n; return this; }
      single() { this.modo = 'single'; return this; }
      maybeSingle() { this.modo = 'maybe'; return this; }
      then(ok, mal) { return this.ejecutar().then(ok, mal); }

      async ejecutar() {
        await esperar(60 + Math.random() * 140);
        try {
          return this.correr();
        } catch (e) {
          return { data: null, error: { message: e.message, code: e.code || '' }, count: null };
        }
      }
      correr() {
        const tabla = db[this.tabla];
        if (!tabla) throw error(`relation "public.${this.tabla}" does not exist`, '42P01');
        const coincide = (r) => this.filtros.every((f) => f(r));

        if (this.op === 'insert') {
          const filas = (Array.isArray(this.datos) ? this.datos : [this.datos]).map((d) => prepararInsert(this.tabla, d));
          filas.forEach((f) => tabla.push(f));
          filas.forEach((f) => emitir(this.tabla, 'INSERT', f, null));
          return this.salida(filas);
        }
        if (this.op === 'update') {
          const filas = tabla.filter(coincide);
          filas.forEach((f) => {
            const viejo = copiar(f);
            Object.assign(f, copiar(this.datos));
            if (CON_ACTUALIZADO.has(this.tabla)) f.actualizado = ahora();
            emitir(this.tabla, 'UPDATE', f, viejo);
          });
          return this.salida(filas);
        }
        if (this.op === 'delete') {
          const filas = tabla.filter(coincide);
          db[this.tabla] = tabla.filter((r) => !coincide(r));
          filas.forEach((f) => emitir(this.tabla, 'DELETE', null, { id: f.id }));
          return this.salida(filas);
        }
        let filas = tabla.filter(coincide);
        const total = filas.length;
        filas = ordenar(filas, this.ordenes);
        if (this.lim != null) filas = filas.slice(0, this.lim);
        return this.final(filas.map((f) => embeber(copiar(f), this.cols)), total);
      }
      salida(filas) {
        if (!this.devolver) return { data: null, error: null, count: null };
        return this.final(filas.map((f) => embeber(copiar(f), this.cols)), filas.length);
      }
      final(filas, total) {
        const count = this.conCount ? total : null;
        const varias = { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' };
        if (this.modo === 'single') return filas.length === 1 ? { data: filas[0], error: null, count } : { data: null, error: varias, count };
        if (this.modo === 'maybe') return filas.length > 1 ? { data: null, error: varias, count } : { data: filas[0] || null, error: null, count };
        return { data: filas, error: null, count };
      }
    }

    /* ----------------------------------------------------------------------
       Tiempo real (postgres_changes)
       ---------------------------------------------------------------------- */

    const canales = new Set();
    function emitir(tabla, tipo, nuevo, viejo) {
      const carga = { schema: 'public', table: tabla, eventType: tipo, commit_timestamp: ahora(), new: nuevo ? copiar(nuevo) : {}, old: viejo ? copiar(viejo) : {}, errors: null };
      canales.forEach((ch) => {
        ch.oyentes.forEach((o) => {
          const f = o.filtro || {};
          if (f.table && f.table !== tabla) return;
          if (f.event && f.event !== '*' && f.event !== tipo) return;
          setTimeout(() => { try { o.cb(copiar(carga)); } catch (e) { console.error(e); } }, 20);
        });
      });
    }
    function channel(nombre) {
      return {
        nombre,
        oyentes: [],
        on(tipo, filtro, cb) { if (tipo === 'postgres_changes') this.oyentes.push({ filtro, cb }); return this; },
        subscribe(cb) {
          canales.add(this);
          if (cb) setTimeout(() => cb('SUBSCRIBED'), 250);
          iniciarVida();
          return this;
        },
        unsubscribe() { canales.delete(this); return Promise.resolve('ok'); },
      };
    }
    function removeChannel(ch) { canales.delete(ch); return Promise.resolve('ok'); }

    /* ----------------------------------------------------------------------
       "Vida" de la demo: mensajes que llegan solos para mostrar el tiempo real
       ---------------------------------------------------------------------- */

    const relojes = [];
    let vivo = false;
    function programar(fn, ms) { relojes.push(setTimeout(fn, ms)); }
    function detenerVida() { relojes.splice(0).forEach(clearTimeout); vivo = false; }
    function buscarConv(id) { return db.conversaciones.find((c) => c.id === id); }

    function agregarMensaje(convId, datos, resumen) {
      const c = buscarConv(convId);
      if (!c) return null;
      const fila = Object.assign({
        id: nuevoId('m'), conversacion_id: convId, canal: c.canal, tipo: 'texto', media_url: null, plantilla: null,
        id_externo: null, estado_envio: null, error: null, meta: {}, creado: ahora(),
      }, datos);
      db.mensajes.push(fila);
      emitir('mensajes', 'INSERT', fila, null);
      const viejo = copiar(c);
      c.ultimo_mensaje_en = fila.creado;
      if (fila.direccion === 'entra') {
        c.ultimo_entrante_en = fila.creado;
        c.no_leidos = (Number(c.no_leidos) || 0) + 1;
        if (c.canal === 'whatsapp') c.ventana_hasta = new Date(Date.now() + DIA * MIN).toISOString();
      }
      if (resumen) c.resumen = resumen;
      c.actualizado = ahora();
      emitir('conversaciones', 'UPDATE', c, viejo);
      return fila;
    }
    function cambiarEstadoEnvio(id, estado) {
      const m = db.mensajes.find((x) => x.id === id);
      if (!m || m.estado_envio === 'fallido') return;
      m.estado_envio = estado;
      emitir('mensajes', 'UPDATE', m, null);
    }
    function responderIA(convId, texto, resumen) {
      const c = buscarConv(convId);
      if (!c || c.estado !== 'ia' || !c.ia_activa || db.negocio[0].ia_activa === false) return;
      const m = agregarMensaje(convId, { direccion: 'sale', autor: 'ia', texto, estado_envio: 'enviado' }, resumen);
      extra.turnos += 1;
      extra.gasto += 0.0011;
      if (c.canal === 'whatsapp') {
        programar(() => cambiarEstadoEnvio(m.id, 'entregado'), 900);
        programar(() => cambiarEstadoEnvio(m.id, 'leido'), 3200);
      }
    }

    const CHARLA = [
      ['Ya, perfecto. ¿Y a Viña del Mar cuánto se demora el envío?', 'A Viña del Mar llega en 2 a 3 días hábiles con Starken. Sobre $30.000 el envío es gratis.'],
      ['Buenísimo, gracias! una última cosa, ¿puedo pagar con débito?', 'Sí, puedes pagar con débito, crédito o transferencia en el mismo checkout.'],
      ['Dale, lo reviso con calma y te aviso', '¡Perfecto! Cualquier duda me escribes por aquí.'],
    ];
    let turnoCharla = 0;
    // Después de que alguien del equipo escribe, el cliente responde a los ~1,5 s.
    // (La IA ya no contesta ahí: escribir a mano deja la conversación en "humano".)
    function simularRespuesta(convId) {
      const [cliente, ia] = CHARLA[turnoCharla++ % CHARLA.length];
      programar(() => {
        const c = buscarConv(convId);
        if (!c || c.estado === 'cerrada') return;
        agregarMensaje(convId, { direccion: 'entra', autor: 'cliente', texto: cliente });
        programar(() => responderIA(convId, ia), 1700);
      }, 1500);
    }

    function iniciarVida() {
      if (vivo) return;
      vivo = true;
      // 1) La IA contesta la pregunta pendiente de Javiera.
      programar(() => responderIA('v-javiera',
        'Usándolo todas las noches, el frasco de 30 ml te dura unas 6 a 7 semanas. Si quieres, te dejo el carrito listo: https://tienda-aurora.example/cart/4471:1',
        'Preguntó si el sérum sirve para piel mixta y cuánto dura. La IA le dejó el carrito.'), 7000);
      // 2) Llega una persona nueva por el chat de la tienda.
      programar(() => {
        const contacto = { id: 'c-nuevo', nombre: null, telefono: null, email: null, web_id: 'demo-visitante-002', shopify_id: null, origen: 'web', etiquetas: [], notas: null, n_pedidos: 0, total_compras: 0, ultima_compra: null, baja: false, creado: ahora(), actualizado: ahora() };
        db.contactos.push(contacto);
        const c = { id: 'v-nuevo', contacto_id: 'c-nuevo', canal: 'web', estado: 'ia', ia_activa: true, asignada_a: null, ultimo_mensaje_en: ahora(), ultimo_entrante_en: null, ventana_hasta: null, no_leidos: 0, hilo_externo: null, resumen: 'Visitante pregunta por tarjetas de regalo.', creado: ahora(), actualizado: ahora() };
        db.conversaciones.push(c);
        emitir('conversaciones', 'INSERT', c, null);
        agregarMensaje('v-nuevo', { direccion: 'entra', autor: 'cliente', texto: 'Hola! ¿tienen tarjetas de regalo? es para el cumpleaños de mi mamá' });
        programar(() => responderIA('v-nuevo', '¡Hola! Sí: tenemos tarjetas de regalo digitales. Llegan por correo al tiro y tu mamá elige lo que quiera. Te dejo el link: https://tienda-aurora.example/products/tarjeta-de-regalo'), 3500);
      }, 24000);
    }

    /* ----------------------------------------------------------------------
       Auth, rpc y motor (función "acciones")
       ---------------------------------------------------------------------- */

    const SESION = { access_token: 'demo', token_type: 'bearer', user: USUARIO };
    const auth = {
      async getSession() { return { data: { session: SESION }, error: null }; },
      async signInWithPassword() { await esperar(300); return { data: { session: SESION, user: USUARIO }, error: null }; },
      async signOut() { detenerVida(); return { error: null }; },
      async updateUser(datos) {
        await esperar(400);
        if (datos && datos.password != null && String(datos.password).length < 8) return { data: { user: null }, error: { message: 'Password should be at least 8 characters.' } };
        return { data: { user: USUARIO }, error: null };
      },
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    };

    const extra = { turnos: 0, gasto: 0 };
    async function rpc(nombre) {
      await esperar(150);
      if (nombre !== 'resumen_panel') return { data: null, error: { message: `function public.${nombre} does not exist`, code: '42883' } };
      const n = db.negocio[0];
      const entrantes = db.mensajes.filter((m) => m.direccion === 'entra');
      const ultimo = entrantes.reduce((max, m) => (!max || m.creado > max ? m.creado : max), null);
      const dia = Date.now() - DIA * MIN;
      const hora = Date.now() - 60 * MIN;
      return {
        data: {
          ultimo_entrante: ultimo,
          entrantes_24h: 26 + entrantes.filter((m) => Date.parse(m.creado) > dia).length,
          fallidos_1h: db.mensajes.filter((m) => m.estado_envio === 'fallido' && Date.parse(m.creado) > hora).length,
          turnos_24h: 64 + extra.turnos,
          mudos_24h: 1,
          gasto_hoy: Math.round((0.38 + extra.gasto) * 10000) / 10000,
          gasto_mes: Math.round((9.41 + extra.gasto) * 10000) / 10000,
          conversaciones_hoy: 17,
          en_humano: db.conversaciones.filter((c) => c.estado === 'humano').length,
          sin_leer: db.conversaciones.filter((c) => c.estado !== 'cerrada').reduce((s, c) => s + (Number(c.no_leidos) || 0), 0),
          flujos_activos: db.flujo_ejecuciones.filter((e) => e.estado === 'activa').length,
          tamano_base_mb: 41.6,
          latidos: { reloj: new Date(Date.now() - 40000).toISOString(), correo: new Date(Date.now() - 95000).toISOString(), salud: n.salud.revisado },
          salud: copiar(n.salud),
        },
        error: null,
      };
    }

    function rellenar(cuerpo, variables) {
      return String(cuerpo || '').replace(/\{\{(\d+)\}\}/g, (_, i) => (variables && variables[Number(i) - 1]) || `{{${i}}}`);
    }
    function aprobada(p) { return ['aprobada', 'approved'].includes(String(p.estado || '').toLowerCase()); }
    function ventanaAbierta(c) { return c.canal !== 'whatsapp' || (c.ventana_hasta && Date.parse(c.ventana_hasta) > Date.now()); }
    function claveTemporal() {
      const letras = 'abcdefghjkmnpqrstuvwxyz';
      const numeros = '23456789';
      const t = (fuente, n) => Array.from({ length: n }, () => fuente[Math.floor(Math.random() * fuente.length)]).join('');
      return `${t(letras, 4)}-${t(numeros, 4)}-${t(letras, 4)}`;
    }

    const ACCIONES = {
      async enviar({ conversacion_id, texto }) {
        const c = buscarConv(conversacion_id);
        if (!c) return { ok: false, error: 'No encontramos la conversación.' };
        const t = String(texto || '').trim();
        if (!t) return { ok: false, error: 'El mensaje está vacío.' };
        if (!ventanaAbierta(c)) return { ok: false, error: 'fuera_de_ventana' };
        const m = agregarMensaje(c.id, { direccion: 'sale', autor: 'humano', texto: t, estado_envio: 'enviado', meta: CAMILA });
        // Igual que la función real: escribir a mano toma el control (la IA deja de responder ahí).
        const viejo = copiar(c);
        Object.assign(c, { estado: 'humano', ia_activa: false, no_leidos: 0, actualizado: ahora() });
        if (!c.asignada_a) c.asignada_a = 'e-camila';
        emitir('conversaciones', 'UPDATE', c, viejo);
        if (c.canal === 'whatsapp') {
          programar(() => cambiarEstadoEnvio(m.id, 'entregado'), 800);
          programar(() => cambiarEstadoEnvio(m.id, 'leido'), 2600);
        }
        simularRespuesta(c.id);
        return { ok: true, mensaje_id: m.id };
      },
      async enviar_plantilla({ conversacion_id, plantilla, idioma, variables }) {
        const c = buscarConv(conversacion_id);
        if (!c) return { ok: false, error: 'No encontramos la conversación.' };
        if (c.canal !== 'whatsapp') return { ok: false, error: 'Las plantillas son solo para WhatsApp.' };
        const p = db.plantillas.find((x) => x.nombre === plantilla && (!idioma || x.idioma === idioma));
        if (!p) return { ok: false, error: `No existe la plantilla «${plantilla}».` };
        if (!aprobada(p)) return { ok: false, error: `La plantilla «${plantilla}» todavía no está aprobada por Meta.` };
        const m = agregarMensaje(c.id, { direccion: 'sale', autor: 'humano', tipo: 'plantilla', plantilla: p.nombre, texto: rellenar(p.cuerpo, variables), estado_envio: 'enviado', meta: CAMILA });
        programar(() => cambiarEstadoEnvio(m.id, 'entregado'), 1000);
        return { ok: true, mensaje_id: m.id };
      },
      async sincronizar_plantillas() {
        await esperar(1100);
        db.plantillas.forEach((p) => { p.actualizado = ahora(); });
        return { ok: true, total: db.plantillas.length };
      },
      async probar_agente({ texto }) {
        await esperar(1400);
        const t = String(texto || '').toLowerCase();
        const n = db.negocio[0];
        let respuesta;
        let herramientas = [];
        if (/precio|cu[aá]nto (vale|cuesta|sale)|valor|stock|hay/.test(t)) {
          herramientas = [{ nombre: 'buscar_producto', entrada: { consulta: 'sérum rosa mosqueta' }, salida: { titulo: PRODUCTOS.serum.titulo, precio: PRODUCTOS.serum.precio, stock: 24, url: 'https://tienda-aurora.example/products/serum-rosa-mosqueta' } }];
          respuesta = 'El Sérum de Rosa Mosqueta de 30 ml está a $18.990 y tenemos stock. ¿Te dejo el carrito listo? https://tienda-aurora.example/cart/4471:1';
        } else if (/env[ií]o|despach|llega|demora/.test(t)) {
          respuesta = 'Despachamos a todo Chile con Starken y Chilexpress. A regiones llega en 2 a 5 días hábiles, y sobre $30.000 el envío es gratis. ¿A qué ciudad sería?';
        } else if (/cambi|devol/.test(t)) {
          respuesta = 'Tienes 30 días desde que llega el pedido para cambiarlo, con el producto sellado. Mándame tu número de pedido y te ayudo con el cambio.';
        } else if (/persona|humano|reclamo|molest/.test(t)) {
          herramientas = [{ nombre: 'derivar_a_humano', entrada: { motivo: 'El cliente pide hablar con una persona' }, salida: { ok: true, conversacion: 'pasó a humano; IA apagada' } }];
          respuesta = 'Te paso con una persona del equipo. Te escriben por aquí en un rato.';
        } else {
          herramientas = [{ nombre: 'buscar_en_conocimiento', entrada: { consulta: texto }, salida: { documentos: ['Guía de rutinas por tipo de piel'] } }];
          respuesta = 'Para armar tu rutina, cuéntame tu tipo de piel: ¿seca, mixta o sensible? Con eso te recomiendo por dónde partir.';
        }
        return { ok: true, respuesta, herramientas, costo_usd: 0.0007 + Math.random() * 0.0006, modelo: n.modelo_ia };
      },
      async revisar_salud() {
        await esperar(1300);
        const n = db.negocio[0];
        n.salud.revisado = ahora();
        const r = n.salud.revisiones.find((x) => x.clave === 'entrantes');
        const entrantes = db.mensajes.filter((m) => m.direccion === 'entra');
        const ultimo = entrantes.reduce((max, m) => (!max || m.creado > max ? m.creado : max), null);
        const min = ultimo ? Math.max(0, Math.round((Date.now() - Date.parse(ultimo)) / MIN)) : null;
        if (r && min != null) r.detalle = min < 1 ? 'Recién llegó uno. Los mensajes están llegando.' : `Hace ${min} ${min === 1 ? 'minuto' : 'minutos'}. Los mensajes están llegando.`;
        return { ok: true, salud: copiar(n.salud) };
      },
      async probar_flujo({ flujo_id }) {
        await esperar(900);
        const n = db.negocio[0];
        const f = db.flujos.find((x) => x.id === flujo_id);
        if (!f) return { ok: false, error: 'No encontramos el flujo.' };
        if (!n.numero_prueba) return { ok: false, error: 'Primero escribe tu número de prueba en Ajustes.' };
        return { ok: true, mensaje: `Listo. "${f.nombre}" corre en modo prueba (1 día = 5 segundos) hacia ${n.numero_prueba}. Mira el avance en esta pantalla.` };
      },
      async agregar_persona({ email, nombre, rol }) {
        await esperar(700);
        const correo = String(email || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { ok: false, error: 'El correo no es válido.' };
        if (db.equipo.some((m) => m.email === correo)) return { ok: false, error: 'Ese correo ya está en el equipo.' };
        const fila = prepararInsert('equipo', { email: correo, nombre: nombre || null, rol: rol === 'dueno' ? 'dueno' : 'agente', user_id: nuevoId('u') });
        db.equipo.push(fila);
        return { ok: true, clave_temporal: claveTemporal() };
      },
    };

    async function motor(accion, params) {
      const fn = ACCIONES[accion];
      if (!fn) return { ok: false, error: `Acción desconocida: ${accion}` };
      await esperar(250 + Math.random() * 250);
      try {
        return await fn(params || {});
      } catch (e) {
        return { ok: false, error: e.message || 'Error en la demo.' };
      }
    }

    return {
      demo: true,
      auth,
      from: (tabla) => new Consulta(tabla),
      rpc,
      channel,
      removeChannel,
      motor,
    };
  }

  window.CrmDemo = { crearCliente };
})();
