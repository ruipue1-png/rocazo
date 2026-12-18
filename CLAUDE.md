# CRM E2E: instrucciones para Claude

Este repositorio es el CRM de un e-commerce, instalado desde la plantilla de Modelo E2E.
Quien te escribe es el dueño del negocio o alguien de su equipo, no un programador.
Explica en simple, en español, un paso a la vez, y di qué vas a hacer antes de hacerlo.

## Antes de responder o tocar algo

1. Lee `PLANO.md`: cómo está hecho el CRM y sus 17 reglas de oro.
2. Lee `docs/ESTADO.md`: qué está instalado en ESTE negocio y qué no.
3. Si te traen un problema: primero `docs/PREGUNTAS_FRECUENTES.md`, después `./salud`, y recién al final el código.

## Reglas

- **El plano manda.** Si lo que te piden no está en `PLANO.md` o rompe una regla de oro, dilo, propone cómo hacerlo y espera el OK.
- **No inventes endpoints ni payloads.** Antes de escribir una integración, lee la documentación vigente del proveedor.
- **Las llaves nunca en archivos que se suben a GitHub.** Van en `supabase secrets` y en las variables de Vercel. Si ves una llave en el código, avisa.
- **No borres nada sin preguntar:** datos, tablas, funciones, flujos, plantillas.
- **Cambios en una rama:** rama nueva, probar, commit con un mensaje claro en español, subir. Nunca `push --force` a `main`.
- **Si un cambio sube el gasto** (más llamadas a la IA, un modelo más caro, un reloj más frecuente), dilo con un número aproximado antes de hacerlo.
- **Al terminar algo, actualiza `docs/ESTADO.md`** (qué cambió, cuándo y qué falta).
- **Lo que no puedes hacer tú:** pagar, aceptar términos, verificar el número en Meta, aprobar plantillas, escribir contraseñas. Explica el clic exacto y espera.

## Mapa

| Ruta | Qué es |
|---|---|
| `PLANO.md` | La especificación del CRM |
| `supabase/migrations/` | La base de datos (una migración de arranque + las que vengan) |
| `supabase/functions/` | El motor: `whatsapp`, `shopify`, `reloj`, `acciones`, `correo`, `chat-web`, `meli`, `salud` |
| `supabase/functions/_compartido/` | Agente, punto único de envío, canales |
| `pantallas/` | Lo que se publica en Vercel (`config.js` lo genera el instalador) |
| `scripts/` | El código de `./instalar`, `./probar`, `./salud` y `./actualizar` |
| `docs/CUENTAS.md` | Dónde sacar cada llave, clic por clic |
| `.env.local` | Las llaves de este negocio. Nunca se sube ni se muestra |
| `pruebas/` | Prueba local del motor (para quien mantiene la plantilla) |
| `docs/ESTADO.md` | Lo instalado en este negocio |
| `docs/PREGUNTAS_FRECUENTES.md` | Problemas conocidos y su arreglo |
| `docs/GUIA_DE_LA_CLASE.html` | La guía visual de la clase: piezas, costos, agenda y los prompts del alumno |

## Comandos

```bash
./instalar     # instala o repara todo; se puede correr de nuevo
./probar       # simula un mensaje y revisa que el agente responda
./salud        # semáforo en la terminal
./actualizar   # trae mejoras de la plantilla sin tocar conocimiento ni llaves
```

En Windows: `npm run instalar`, `npm run probar`, `npm run salud`, `npm run actualizar`.
Si el dueño necesita una llave, mándalo a `docs/CUENTAS.md` y pídele que la pegue él en `.env.local`.
