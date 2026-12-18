# Cuentas y llaves: dónde sacar cada una

Todo va a `.env.local` (lo crea `./instalar` la primera vez). Ese archivo nunca se sube a GitHub.
Claude no puede crear cuentas, pagar ni aceptar términos por ti: esos clics son tuyos.

**Usa el mismo correo en todas las cuentas.** Así encuentras todo en un lugar, recuperas cualquier acceso y los cobros te llegan juntos.
La guía visual (`docs/GUIA_DE_LA_CLASE.html`, sección "Tus llaves") tiene pantallazos de cada paso.

## Obligatorio

### 1. Supabase (memoria y motor) · gratis para empezar
1. Entra a supabase.com y crea una cuenta.
2. **New project**: ponle nombre, genera una **Database password** y guárdala. Región: **Americas** (o la más cercana a tu país).
3. Copia a `.env.local`:
   - `SUPABASE_PROYECTO`: el código que aparece en la dirección del proyecto (`supabase.com/dashboard/project/ESTE_CODIGO`).
   - `SUPABASE_DB_CLAVE`: la Database password del paso 2.
   - Acceso: corre `npx supabase login` (abre el navegador). O, si prefieres, menú de tu cuenta → **Access Tokens** → **Generate new token** y pégalo en `SUPABASE_ACCESS_TOKEN`.
4. **Antes de conectar tu número real, pasa a Pro (US$25/mes).** En el plan gratis, si se pasa la cuota, Supabase corta el servicio: le pasó a una tienda real: más de un día sin atender sin que nadie lo notara.

### 2. Vercel (pantallas)
1. Entra a vercel.com y crea una cuenta.
2. Corre `npx vercel login` (abre el navegador). O, si prefieres, **Account Settings → Tokens → Create** y pégalo en `VERCEL_TOKEN`.
3. No actives add-ons (Observability Plus, etc.): las pantallas son archivos fijos y no los necesitan.

### 3. OpenRouter (la IA)
1. Entra a openrouter.ai y crea una cuenta.
2. **Credits**: carga US$10 y activa la **recarga automática**. Sin saldo la IA se calla. (Referencia: una respuesta costó US$0,0003, unas 3.000 por dólar.)
3. **Keys → New key**. Si le pones tope a la llave, que no sea muy bajo: cuando se acaba, la IA se calla (Salud te avisa). Copia a `OPENROUTER_API_KEY`.

### 4. Datos del negocio
- `NEGOCIO_NOMBRE`, `DUENO_EMAIL` (con este correo entras a las pantallas), `TIENDA_URL` (como la ve el cliente).
- `NUMERO_PRUEBA`: tu celular con `+`, para probar flujos sin molestar a clientes.
- `CODIGO_PAIS`: 56 Chile, 52 México, 57 Colombia, 51 Perú, 54 Argentina.

## Recomendado

### 5. YCloud (WhatsApp con coexistencia)
1. Entra a ycloud.com y crea una cuenta.
2. Conecta tu número con **WhatsApp Business App (coexistencia)**: escaneas un código desde la app WhatsApp Business del teléfono y sigues usando la app.
3. Carga saldo para los cobros de Meta por mensaje.
4. **Developers → API key** (o en la portada: View and Manage API Key → Manage), aprieta el ojo y copia a `YCLOUD_API_KEY`.
5. El instalador detecta el número y crea el webhook solo. No pegues nada en YCloud.
6. Crea las plantillas (WhatsApp → Templates). Meta las aprueba en minutos u horas. Nombres que usan los flujos:

| Nombre | Categoría | Texto sugerido ({{1}} nombre) |
|---|---|---|
| `carrito_abandonado` | Marketing | Hola {{1}}, dejaste productos en tu carrito. Te lo guardamos aquí: {{2}} |
| `carrito_abandonado_2` | Marketing | {{1}}, tu carrito sigue esperándote: {{2}}. Si tienes dudas, respóndenos por aquí. |
| `bienvenida` | Marketing | Hola {{1}}, ¡bienvenida! Si quieres te ayudo a elegir: respóndeme por aquí. |
| `bienvenida_recordatorio` | Marketing | {{1}}, ¿pudiste ver la tienda? Cuéntame qué buscas y te recomiendo. |
| `postventa` | Utilidad | Hola {{1}}, ¿llegó bien tu {{2}}? Cualquier cosa, respóndenos por aquí. |
| `recompra` | Marketing | {{1}}, tu {{2}} debe estar por terminarse. ¿Te lo dejo listo para repetir? |
| `recompra_2` | Marketing | {{1}}, última semana de tu {{2}}. Responde "sí" y te mando el link. |

Puedes cambiar los textos; si cambias el nombre, cámbialo también en el flujo.

### 6. Shopify
1. Entra a **dev.shopify.com** con la misma cuenta dueña de la tienda → **Apps → Create app**. Nombre: CRM.
2. En la versión de la app, permisos: `read_products`, `read_inventory`, `read_orders`, `read_customers`.
3. Pide acceso a **datos protegidos del cliente** (nombre, correo, teléfono, dirección). Sin eso no llegan los teléfonos ni el link del carrito.
4. Publica la versión e **instala la app en tu tienda**.
5. En la configuración de la app copia **Client ID** a `SHOPIFY_CLIENT_ID` y **Client secret** a `SHOPIFY_CLIENT_SECRET`.
6. `SHOPIFY_TIENDA`: tu dominio `.myshopify.com` (Admin → Configuración → Dominios).
7. El instalador crea los webhooks solo.

### 7. Chat web
Al terminar, `./instalar` muestra una línea `<script …>`. Pégala en tu tema: **Tienda online → Temas → Editar código → theme.liquid**, justo antes de `</body>`.

## Opcional

### 8. Correo (Gmail)
1. console.cloud.google.com → proyecto nuevo → **APIs → Gmail API → Habilitar**.
2. **Google Auth Platform** (antes "Pantalla de consentimiento"): completa la información de la marca. Si tu correo es de Google Workspace, tipo **Interno**. Si es @gmail.com, tipo Externo y en **Público → Publicar app** (si queda en prueba, el permiso vence cada 7 días).
3. **Credenciales → ID de cliente OAuth → Aplicación web**. URI de redirección: `https://developers.google.com/oauthplayground`. Copia `GMAIL_CLIENT_ID` y `GMAIL_CLIENT_SECRET`.
4. developers.google.com/oauthplayground → engranaje → **Use your own OAuth credentials** (pega las dos). En **Input your own scopes**: `https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send` → **Authorize APIs** con el Gmail de soporte (si avisa "app no verificada": Configuración avanzada → Ir a CRM) → **Exchange authorization code for tokens**. Copia el refresh token a `GMAIL_REFRESH_TOKEN`.

### 9. Mercado Libre
Desde noviembre de 2026 las apps nuevas se piden por formulario. Si ya tienes una app: `MELI_CLIENT_ID`, `MELI_CLIENT_SECRET` y un `MELI_REFRESH_TOKEN` con permiso `offline_access`. Si no, deja este canal apagado.

## Después de pegar las llaves
```bash
./instalar    # tarda alrededor de 1 minuto (medido en un proyecto vacío)
./probar      # simula clientes y te dice si la IA contesta y cuánto costó
```
