# PLANO del CRM E2E (v1)

Este documento es el CRM. Todo lo que Claude construya o cambie tiene que cuadrar con lo que dice aquí.
Si algo no está en el plano, se propone y se espera el OK del dueño antes de hacerlo.

Nació de la plataforma de un e-commerce real, después de meses en producción. Esta versión es la simple: lo que de verdad se usa.
Esta versión hace lo mismo que importa con mucho menos: 13 tablas, 1 migración, sin servidor propio.

---

## 1. Qué es

Un CRM de conversaciones con IA para un e-commerce:

- Todos los clientes y sus mensajes (WhatsApp, correo, chat de la web, Mercado Libre) en una sola bandeja.
- Un agente de IA que responde, vende y deriva a una persona cuando hace falta.
- Flujos que trabajan solos con los pedidos de Shopify: bienvenida, carrito abandonado, postventa y recompra.

Un proyecto de Supabase = un negocio. No hay multi-empresa: eso fue lo que más complicó la versión original.

---

## 2. Las piezas, de arriba hacia abajo

| Capa | Servicio | Qué hace |
|---|---|---|
| Canales | YCloud (WhatsApp con coexistencia), Gmail, chat web, Mercado Libre | Donde escribe el cliente. Coexistencia = el número sigue funcionando en la app WhatsApp Business del celular y además en el CRM |
| Datos de venta | Shopify | Pedidos, clientes, carritos, productos, precio y stock en vivo |
| Cerebro | OpenRouter → modelo Claude | Lee la conversación, el conocimiento y usa herramientas para decidir la respuesta |
| Motor | Supabase Edge Functions + pg_cron | Recibe los avisos (webhooks), llama al cerebro, envía, y mueve los flujos con relojes |
| Memoria | Supabase Postgres | Contactos, conversaciones, mensajes, pedidos, flujos, conocimiento, registro de la IA |
| Pantallas | Vercel (página estática) | Lo que usa el equipo: bandeja, contactos, flujos, plantillas, conocimiento, salud |
| Código | GitHub + Claude Code | Historial y respaldo de cada cambio; de aquí salen las actualizaciones de la plantilla |

Lo que cambia respecto a la versión original: el cerebro y los relojes ya no viven en Vercel, viven en Supabase.
Vercel solo sirve las pantallas (archivos estáticos), así que casi no cobra y un deploy fallido no deja al agente mudo.

---

## 3. Reglas de oro (cada una salió de un problema real en producción)

1. **Todo mensaje entrante se guarda antes de procesarlo.** YCloud no permite leer los entrantes después por API: lo que no se guardó al llegar, se perdió.
2. **Al webhook se le responde 200 al tiro** y el trabajo se hace en segundo plano (`EdgeRuntime.waitUntil`).
3. **Un solo punto de envío** (`_compartido/enviar.ts`). Ahí se revisa la ventana de 24 h, las bajas y el canal. Nadie más envía.
4. **Fuera de la ventana de 24 h solo salen plantillas aprobadas por Meta.** La IA nunca puede saltarse esto.
5. **Ráfagas:** si el cliente manda 3 mensajes seguidos, se espera 4 segundos y se responde una vez, al último.
6. **Una llamada al modelo por turno** (más las de herramientas, máximo 4 vueltas). Nada de cadenas de "corrección": en la versión original llegaron a 2,35 llamadas por turno y eran la mayor parte del gasto.
7. **Razonamiento en esfuerzo bajo y tope de salida de 2.000 tokens.** El razonamiento cuenta como salida: con un tope chico (800) el agente se quedaba mudo en 17 % de los turnos.
8. **Precio y stock siempre por herramienta** (Shopify en vivo). Nunca escritos en el conocimiento: envejecen y el agente los repite.
9. **El conocimiento se edita en la pantalla y aplica en el mensaje siguiente.** Sin pasos de "publicar".
10. **Derivar a humano apaga la IA en esa conversación.** Solo una persona la vuelve a encender.
11. **Sin saldo en OpenRouter el agente queda mudo sin dar error** (HTTP 402). La salud avisa bajo US$5.
12. **Imágenes desde el CDN de Shopify, no desde Supabase Storage.** En la versión original las imágenes de las plantillas se comieron la cuota de transferencia.
13. **Supabase Pro antes de conectar el número real.** En el plan gratis, al pasar la cuota la API se corta (402) mientras el panel sigue abriendo: así se llegó a pasar más de un día sin atender sin que nadie lo notara.
14. **Las llaves nunca van en el código.** Van en los secretos de Supabase y en las variables de Vercel. `.env.local` está en `.gitignore`.
15. **Quien pide no recibir más mensajes queda de baja** y sale de todos los flujos. Las bajas no se reactivan solas.
16. **Endpoints públicos con freno:** el chat web acepta solo el dominio de la tienda y máximo 10 mensajes por minuto por visitante.
17. **No se inventan endpoints ni payloads.** Antes de escribir una integración se lee la documentación vigente del proveedor (YCloud, Shopify, Gmail, Mercado Libre, OpenRouter, Supabase).

---

## 4. Memoria: 13 tablas (una sola migración)

Nombres en español, `snake_case`, `id uuid`, `creado timestamptz default now()`.

| Tabla | Columnas clave |
|---|---|
| `negocio` (1 fila) | nombre, rubro, tienda_url, tono, horario_atencion, zona_horaria, codigo_pais, modelo_ia, esfuerzo_ia, prompt_base, ia_activa, numero_prueba, modo_prueba, latidos, salud |
| `equipo` | user_id (auth.users), nombre, rol (`dueno` o `agente`), activo |
| `contactos` | nombre, telefono (E.164, único), email (único), shopify_id, meli_id, web_id, origen, etiquetas text[], notas, n_pedidos, total_compras, ultima_compra (los contadores los mantiene la base), baja, baja_motivo |
| `conversaciones` | contacto_id, canal (`whatsapp`, `correo`, `web`, `meli`), estado (`ia`, `humano`, `cerrada`), ia_activa, asignada_a, ultimo_mensaje_en, ventana_hasta, no_leidos, hilo_externo |
| `mensajes` | conversacion_id, direccion (`entra`, `sale`), autor (`cliente`, `ia`, `humano`, `flujo`), tipo, texto, media_url, plantilla, id_externo (único por canal: evita duplicados), estado_envio, error |
| `pedidos` | contacto_id, shopify_id (único), numero, total, moneda, productos jsonb, estado_pago, estado_envio, entregado_en, creado_en_shopify |
| `carritos` | contacto_id, shopify_checkout_id (único), url_recuperacion, total, productos jsonb, actualizado_en_shopify, recuperado |
| `conocimiento` | titulo, contenido (markdown), siempre (va en cada mensaje o se consulta con herramienta), activo |
| `plantillas` | nombre, idioma, categoria, estado (`aprobada`, `pendiente`, `rechazada`), cuerpo, variables (espejo de YCloud) |
| `flujos` | nombre, disparador, pasos jsonb, salir_si text[], activo, max_por_hora, solo_en_horario |
| `flujo_ejecuciones` | flujo_id, contacto_id, ciclo, paso_actual, proximo_en, estado (`activa`, `terminada`, `salio`, `error`), historial jsonb. Único (flujo_id, contacto_id, ciclo) |
| `registro_ia` | conversacion_id, modelo, tokens_entrada, tokens_salida, costo_usd, herramientas jsonb, duracion_ms, resultado (`respondio`, `derivo`, `mudo`, `error`), error |
| `eventos_sistema` | tipo (`latido`, `alerta`, `error`), origen, detalle jsonb |

Seguridad (RLS) en todas: lee y escribe quien está activo en `equipo`. Las funciones usan la service role.
Realtime activado en `mensajes` y `conversaciones` para que la bandeja se mueva sola.

---

## 5. Motor: funciones de Supabase (Deno + TypeScript)

| Función | Quién la llama | Qué hace |
|---|---|---|
| `whatsapp` | YCloud (webhook) | Verifica la firma. Entrante: crea o encuentra contacto y conversación, guarda el mensaje, renueva `ventana_hasta`, detecta baja, y si la IA está activa despierta al agente. Estados (entregado, leído, fallido): actualiza `estado_envio` |
| `shopify` | Shopify (webhooks) | Verifica HMAC. Pedidos, clientes y checkouts a `contactos`, `pedidos`, `carritos`. Inscribe y saca de flujos |
| `reloj` | pg_cron, cada minuto | Marca carritos abandonados (60 min sin pedido), avanza `flujo_ejecuciones` vencidas en lotes de 50 respetando `max_por_hora` y horario, deja un latido |
| `acciones` | Pantallas (usuario logueado) e instalador (clave interna) | Enviar a mano, enviar plantilla, sincronizar plantillas, probar el agente, probar un flujo, revisar salud, agregar personas al equipo, conectar e importar Shopify |
| `correo` | pg_cron, cada 2 min | Gmail: trae correos de personas (no avisos automáticos) a la bandeja; responde en el mismo hilo, 6 por vuelta, el resto queda en fila |
| `chat-web` | Burbuja de la tienda | Recibe mensajes del visitante y devuelve las respuestas (consulta cada 3 s mientras está abierta) |
| `meli` | pg_cron, cada 5 min | Preguntas sin responder a la bandeja; la IA responde por la API (sin links ni teléfonos) |
| `salud` | pg_cron, cada 15 min | Revisa todo (sección 9) y avisa al dueño por correo |

Módulos compartidos en `supabase/functions/_compartido/`: `agente.ts`, `enviar.ts`, `canales/` (ycloud, gmail, web, meli), `shopify.ts`, `openrouter.ts`.

Los relojes se crean con `pg_cron` + `pg_net` llamando a la función con la clave interna (`CRM_CLAVE`) guardada en Vault.
Ninguna función usa el candado JWT de Supabase: cada una trae el suyo (firma de YCloud, HMAC de Shopify, sesión del equipo o clave interna).

---

## 6. Cerebro: el agente

**Modelo** (se elige en Ajustes; queda en `negocio.modelo_ia`):
- `anthropic/claude-haiku-5.5` por defecto. Probado atendiendo ventas reales. US$0,10 entrada y US$0,50 salida por millón de tokens.
- `anthropic/claude-sonnet-5.5` si el negocio necesita más criterio (mayoristas, productos técnicos). US$2 y US$10 por millón.
- Precios de OpenRouter a diciembre de 2026: revisar antes de presupuestar.

**Cómo se arma cada turno** (en este orden, para que se aproveche la caché):
1. `negocio.prompt_base` + reglas fijas (abajo).
2. Documentos de `conocimiento` con `siempre = true`.
3. Ficha del contacto: nombre, pedidos, carrito abierto, notas.
4. Últimos 30 mensajes de la conversación.

Parámetros: `reasoning: { effort: "low" }`, `max_tokens: 2000`, herramientas con `tool_choice: "auto"`.

**Herramientas:**

| Herramienta | Qué hace |
|---|---|
| `buscar_producto` | Busca en Shopify: nombre, variantes, precio, stock y link |
| `armar_carrito` | Devuelve un link de carrito listo para pagar (`https://TIENDA/cart/VARIANTE:CANTIDAD,...`) |
| `consultar_pedido` | Estado de pago y despacho de un pedido del contacto |
| `buscar_en_conocimiento` | Busca en los documentos con `siempre = false` |
| `anotar` | Guarda una nota útil en la ficha del contacto |
| `derivar_a_humano` | Pasa la conversación a `humano`, apaga la IA y avisa al equipo |

**Reglas fijas del agente:**
- Responde corto: máximo 3 frases, salvo que pidan detalle. Una pregunta por mensaje.
- Nunca inventa precios, stock, plazos ni políticas. Si no está en una herramienta o en el conocimiento, deriva.
- No promete resultados del producto.
- Deriva si el cliente pide una persona, está molesto, reclama un pedido con problema o pide algo fuera de lo que sabe.
- Habla en el tono de `negocio.tono` y en el idioma del cliente.

Cada turno deja una fila en `registro_ia` con tokens y costo.
Medido el 17-12-2026 en una instalación real con Haiku 5.5: un turno costó US$0,0003 y la IA tardó 1,8 s (más la espera de ráfaga de 4 s).

---

## 7. Flujos que vienen listos (todos nacen apagados)

| Flujo | Disparador | Pasos | Sale si |
|---|---|---|---|
| Bienvenida | Cliente nuevo en Shopify con teléfono y sin compras | Al tiro, +2 días | Compra o baja |
| Carrito abandonado | Checkout sin pedido en 60 min | Al detectarlo, +24 h | Compra o baja |
| Postventa | Pedido entregado | +3 días: "¿llegó bien?" | Baja |
| Recompra | Pedido entregado | Día 24 y día 30 | Compra o baja |

Recompra en el día 24 y no en el 30: en la tienda donde se probó, el día 24 vendió más.
Cada paso es `esperar`, `enviar_plantilla`, `enviar_correo`, `condicion` o `fin`.
Probar un flujo: con el número de prueba del dueño, los tiempos se aceleran (1 día = 5 segundos): la recompra del día 24 llega en 2 minutos.
`negocio.modo_prueba` encendido: los flujos solo le escriben al número de prueba.
El despacho de Shopify (`fulfilled`) cuenta como entrega.

---

## 8. Pantallas (Vercel, sin paso de compilación)

`pantallas/index.html` + `app.js` + `estilo.css`. supabase-js desde CDN. Entra con correo y contraseña de Supabase Auth; solo quien está en `equipo`.

| Vista | Qué tiene |
|---|---|
| Bandeja | Lista de conversaciones por canal y estado; el chat; la ficha del cliente con pedidos. Botones: tomar control, devolver a la IA, enviar plantilla |
| Contactos | Búsqueda, etiquetas, historial de compras |
| Flujos | Activar y pausar, ver quién va en qué paso, editar tiempos y plantillas |
| Plantillas | Espejo de YCloud con su estado; botón sincronizar |
| Conocimiento | Documentos del agente; "siempre" o "a pedido"; probar una pregunta |
| Salud | Semáforo de la sección 9 y gasto de IA del día y del mes |
| Ajustes | Datos del negocio, tono, modelo, equipo |

Estética: la del Panel del holding (fondo oscuro, Manrope, tarjetas de vidrio). Tiene que funcionar bien en el celular: el equipo atiende desde ahí.

---

## 9. Salud (lo que mira el semáforo)

| Revisión | Rojo si |
|---|---|
| Último mensaje entrante | Más de 3 h sin entrantes en horario de atención |
| Saldo de OpenRouter | Menos de US$5 (lo menor entre el saldo de la cuenta y el tope de la llave) |
| Reloj | Sin latido hace más de 10 minutos |
| Envíos fallidos | Más de 5 en la última hora |
| Turnos mudos de la IA | Más de 5 % en las últimas 24 h |
| Espacio de la base | Sobre 400 MB (amarillo; el plan gratis trae 500) |
| Saldo de YCloud | Menos de US$5 (amarillo) |

---

## 10. Orden de construcción

Cada fase termina con su prueba. No se pasa a la siguiente sin que la anterior esté lista.

| Fase | Qué | Listo cuando |
|---|---|---|
| 1 | Migración única, RLS, equipo | El dueño entra a las pantallas con su correo |
| 2 | Pantallas en Vercel | La bandeja abre en el celular |
| 3 | WhatsApp (función `whatsapp` + `enviar`) | Un mensaje al número aparece en menos de 3 s; una respuesta desde la bandeja llega al celular |
| 4 | Agente + conocimiento | Con la IA activa responde en menos de 15 s; "quiero hablar con una persona" deriva y apaga la IA |
| 5 | Shopify + herramientas | Un pedido de prueba aparece en la ficha; el agente da el precio real y un link de carrito que abre el pago |
| 6 | Flujos + reloj | En modo prueba el flujo de recompra llega entero al número del dueño |
| 7 | Correo | Un correo a soporte entra a la bandeja y la respuesta llega en el mismo hilo |
| 8 | Chat web | La burbuja aparece en la tienda y la conversación entra a la bandeja |
| 9 | Mercado Libre (opcional) | Una pregunta de prueba se responde desde la bandeja |
| 10 | Salud + instalador | `./instalar` deja un proyecto vacío funcionando; la salud en verde |

---

## 11. Instalación y comandos

Las llaves van en `.env.local` (copia de `.env.ejemplo`, nunca se sube a GitHub). Dónde sacar cada una: `docs/CUENTAS.md`.

| Comando (Windows: `npm run …`) | Qué hace |
|---|---|
| `./instalar` | Enlaza Supabase, aplica la migración, carga las llaves, sube las 8 funciones, guarda la clave del reloj en Vault, crea el webhook en YCloud y los de Shopify por API, crea tu acceso, trae 90 días de pedidos y las plantillas, publica las pantallas en Vercel y muestra la salud. Mide cuánto tardó. Se puede correr de nuevo sin romper nada |
| `./probar` | Simula un cliente por WhatsApp, chat web y Shopify con números de prueba (+5690000000X, nunca salen) y revisa que todo responda; dice cuánto costó un turno; borra lo que creó |
| `./salud` | Muestra el semáforo en la terminal |
| `./actualizar` | Trae las mejoras de la plantilla y reinstala, sin tocar el conocimiento, los flujos ni las llaves |

**Secretos del motor** (solo nombres): `OPENROUTER_API_KEY`, `CRM_CLAVE` (la genera el instalador), `YCLOUD_API_KEY`, `YCLOUD_NUMERO`, `YCLOUD_WEBHOOK_SECRET` (lo trae el instalador),
`SHOPIFY_TIENDA`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` (también firma los webhooks),
`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `MELI_CLIENT_ID`, `MELI_CLIENT_SECRET`, `MELI_REFRESH_TOKEN`, `ALERTA_CORREO`.
Las pantallas solo reciben la URL del proyecto y la llave pública (`pantallas/config.js`, generado).

**Prueba local** (solo para quien mantiene la plantilla): `pruebas/local.ts` corre el motor entero contra Postgres y PostgREST locales con WhatsApp, Shopify y OpenRouter simulados. Ver `pruebas/LEEME.md`.

---

## 12. Integraciones: lo que hay que saber antes

- **YCloud:** con coexistencia es un número por cuenta. El número se conecta escaneando desde la app WhatsApp Business. Meta cobra por mensaje según su tabla; YCloud dice no recargar ese costo.
- **Shopify:** las apps se crean en el Dev Dashboard (las "apps personalizadas" del admin antiguo ya no se crean), en la misma organización que la tienda: así el motor pide su acceso solo (client credentials, dura 24 h y se renueva). Permisos: `read_products`, `read_inventory`, `read_orders`, `read_customers`, más acceso a datos protegidos del cliente (nombre, correo, teléfono, dirección): sin eso no llegan teléfonos ni el link del carrito abandonado. Los permisos van en cada versión de la app: después de cambiarlos hay que volver a autorizarla.
- **Gmail:** con una cuenta de Google Workspace, la app de Google se crea como interna. Con una @gmail.com, si la app queda en modo prueba el permiso vence cada 7 días: hay que publicarla.
- **Mercado Libre:** desde el 17 de noviembre de 2026 no se pueden crear apps nuevas desde el DevCenter (se piden por formulario). Este módulo es solo para quien ya tiene una app.
- **OpenRouter:** el saldo es prepago. Activar la recarga automática o la alerta de la sección 9.
