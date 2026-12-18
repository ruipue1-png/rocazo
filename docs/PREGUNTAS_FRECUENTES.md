# Preguntas frecuentes

Cada problema tiene: lo que ves, por qué pasa y cómo se arregla.
Antes de cambiar código, corre `./salud`: la mayoría se ve ahí.

Si tu problema no está aquí, pégale a Claude esto:
"Tengo este problema: (lo que ves). Revisa docs/PREGUNTAS_FRECUENTES.md y ./salud antes de cambiar nada. Explícame la causa en simple y propón el arreglo. No cambies nada sin mi OK."
Cuando se resuelva, pídele que lo agregue a este archivo.

---

## El agente

### No responde nada (queda mudo)
Nadie queda sin respuesta: si la IA no puede contestar, la conversación pasa sola a "humano" y aparece en la bandeja.
- **Sin saldo en OpenRouter.** Salud lo marca en rojo y te avisa por correo. Arreglo: cargar saldo y activar la recarga automática.
- **La IA está apagada en esa conversación.** Pasa cuando derivó a una persona. Arreglo: en la bandeja, "devolver a la IA".
- **La IA está apagada para todo el negocio.** Ajustes, interruptor general.
- **Tope de salida muy bajo.** El razonamiento del modelo cuenta como salida. Si alguien bajó `max_tokens` de 2.000, súbelo de nuevo.

### Inventa precios o promete cosas
- El precio está escrito en el conocimiento y está viejo. Arreglo: sácalo de ahí. El precio y el stock se leen de Shopify con `buscar_producto`.
- Falta la política en el conocimiento (cambios, envíos, plazos). Arreglo: escríbela en Conocimiento y márcala "siempre".

### Cambié el conocimiento y sigue diciendo lo viejo
- Revisa que el documento esté activo y que no haya otro documento viejo que diga lo contrario.
- Aplica desde el mensaje siguiente; los mensajes anteriores de la conversación siguen ahí y el agente los lee.

### Responde muy largo
- Cambia el tono en Ajustes o agrega al prompt base: "máximo 3 frases".

### Gasta mucho
- Mira en Salud el costo por conversación.
- Pasos en orden: modelo `anthropic/claude-haiku-5.5`, esfuerzo bajo, documentos "siempre" más cortos (los largos, "a pedido").

---

## WhatsApp

### Los mensajes no llegan a la bandeja
- **El webhook de YCloud no está o cambió.** Arreglo: corre `./instalar` de nuevo: lo revisa y lo crea solo.
- **Tu cuenta de YCloud tiene varios números.** El CRM atiende solo el de `YCLOUD_NUMERO` en `.env.local`. Revisa que sea el correcto y corre `./instalar`.
- **Supabase cortó el proyecto por cuota (plan gratis).** El panel de Supabase sigue abriendo, pero la API responde 402. Arreglo: pasar a Pro. Ojo: lo que entró durante el corte no se recupera por API.

### Perdí mensajes durante una caída
- YCloud no deja leer los mensajes entrantes por API. Hay que mirarlos a mano en la bandeja de YCloud o en el celular (coexistencia).
- Por eso: plan Pro y alerta de salud activa.

### No puedo escribirle a un cliente que no me ha escrito
- Es la regla de Meta: pasadas 24 horas desde el último mensaje del cliente, solo se puede enviar una plantilla aprobada.

### Mi plantilla no aparece
- Meta todavía no la aprueba, o falta sincronizar. Arreglo: Plantillas, botón "sincronizar".

### Los mensajes salen pero no llegan al cliente
- Mira `estado_envio` en la bandeja. Si dice fallido, el error dice por qué (número mal escrito, plantilla pausada por Meta, cliente bloqueó al número).

---

## Shopify

### Los pedidos no aparecen en el CRM
- Los webhooks no están creados. Arreglo: `./instalar` los crea.
- La app de Shopify no está en la misma organización que la tienda (Dev Dashboard), así que el CRM no puede pedir su acceso. Arreglo: créala desde la cuenta dueña de la tienda.
- La app no tiene permiso para pedidos o clientes. Arreglo: agrega el permiso en una versión nueva de la app en el Dev Dashboard y **vuelve a autorizarla en la tienda**; si no, sigue con los permisos viejos.

### Los clientes llegan sin teléfono o el carrito abandonado no trae link
- Falta el acceso a **datos protegidos del cliente** en la app de Shopify (nombre, correo, teléfono, dirección). Arreglo: pídelo en el Dev Dashboard, publica una versión nueva y vuelve a autorizar la app.
- Mientras tanto el CRM arma el link del carrito con los productos, pero sin teléfono no hay a quién escribirle.

### El link de carrito no funciona
- El agente usó un ID de producto en vez de un ID de variante. El formato es `https://tu-tienda.com/cart/VARIANTE:CANTIDAD`.

---

## Flujos

### Activé un flujo y no sale nada
- Las plantillas del flujo no están aprobadas, o el nombre en el flujo no es igual al de YCloud. Sincroniza en Plantillas.
- Está encendido el **modo prueba** (Ajustes): los flujos solo le escriben a tu número.
- La bienvenida espera 15 minutos a propósito: quien está pagando también aparece como cliente nuevo, y a esa persona no se le manda.
- El flujo es "solo en horario" y es de noche.
- El reloj no está corriendo: `./salud` lo dice ("sin latido").

### Le llegó dos veces el mismo mensaje a alguien
- No debería: cada paso de cada persona se guarda una sola vez. Pásale a Claude el nombre del flujo y el número para revisar `flujo_ejecuciones`.

### Una persona pidió no recibir más
- Escribe "baja" en su ficha o el agente la marca solo si lo pide. Sale de todos los flujos y no vuelve a entrar sola.

---

## Correo

### Llegaron muchos correos y responde de a poco
- Es a propósito: responde 6 por vuelta (cada 2 minutos) para no pasarse del tiempo límite. Los demás esperan en fila y no se pierden.

### No responde los avisos automáticos
- Es a propósito: los correos de no-reply, promociones y notificaciones no se contestan.

### Gmail se desconecta cada 7 días
- La app de Google quedó en modo prueba. Arreglo: publicarla, o usar una cuenta de Google Workspace con la app como interna.

---

## Mercado Libre

### La respuesta salió sin el link o sin el teléfono
- Es a propósito: Mercado Libre castiga las respuestas con links, correos o teléfonos. El CRM los quita aunque la IA los escriba.

### No puedo crear la app
- Desde el 17 de noviembre de 2026 Mercado Libre no deja crear apps nuevas desde el DevCenter; se piden por formulario. Si ya tienes una app, úsala. Si no, sáltate este módulo.

---

## Instalación

### "Supabase no te reconoce" o "Vercel no te reconoce"
- Corre `npx supabase login` o `npx vercel login` (abre el navegador), o pega el token en `.env.local` (ver `docs/CUENTAS.md`). Después, `./instalar` de nuevo.

### Falla al aplicar la base de datos
- La clave de la base (`SUPABASE_DB_CLAVE`) no es la del proyecto. Se cambia en Supabase: Project Settings, Database, Reset database password.

### ¿Puedo correr `./instalar` otra vez?
- Sí. No borra datos ni duplica nada: revisa y repara.

---

## Costos y cuentas

### Supabase me avisa que me pasé de transferencia
- Casi siempre son imágenes servidas desde Supabase Storage. Arreglo: usar el link del CDN de Shopify.

### La cuenta de Vercel sube sola
- Las pantallas son estáticas y casi no gastan. Si sube, revisa en Vercel los add-ons (Observability, CDN) y apágalos.

---

## GitHub y cambios

### Claude cambió algo y se rompió
- Cada cambio queda guardado en GitHub. Pídele: "revierte el último cambio y explícame qué pasó".

### Quiero las mejoras nuevas de la plantilla
- Corre `./actualizar`. No toca tu conocimiento ni tus llaves.
