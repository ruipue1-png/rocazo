# CRM E2E

Un CRM con IA para tu e-commerce. Todos tus canales en una sola bandeja:

- **WhatsApp** (con coexistencia: sigues usando la app en tu teléfono)
- **Shopify:** pedidos, clientes y carritos abandonados
- **Correo** (Gmail)
- **Chat en tu tienda** (una burbuja que se pega con una línea)
- **Mercado Libre** (solo si ya tienes una app de Mercado Libre)

Un agente de IA responde con el precio y el stock reales de tu tienda y arma el link del carrito. Además, los flujos mandan solos el carrito abandonado, la postventa y la recompra.

Es la plantilla de la clase *"Crea tu propio CRM"* de **Modelo E2E**.

**Guía visual de la clase:** [`docs/GUIA_DE_LA_CLASE.html`](docs/GUIA_DE_LA_CLASE.html). Descárgala y ábrela en tu navegador: cómo funciona, cuánto cuesta, las dos clases y los prompts para copiar.

---

## Antes de empezar: esto es tuyo

- Usas **tus propias cuentas** y pagas **tus propios cobros**. Nada de tu CRM pasa por servidores de otra persona.
- **No hay soporte personal.** Tu soporte es Claude: este repositorio trae instrucciones (`CLAUDE.md`) para que Claude te guíe, revise y arregle.
- **Es solo para alumnos de Modelo E2E.** Puedes usarlo y cambiarlo para tu propio negocio. No se puede vender, revender ni ofrecer como servicio a otros. Detalle en [`LICENSE`](LICENSE).

## Lo que necesitas

| Cuenta | Para qué | Costo aproximado |
|---|---|---|
| [Supabase](https://supabase.com) | Base de datos y motor | Gratis para probar. US$25/mes (Pro) antes de conectar tu número real |
| [Vercel](https://vercel.com) | Las pantallas | Gratis |
| [OpenRouter](https://openrouter.ai) | La IA | Prepago. Una respuesta cuesta ~US$0,0003 |
| [YCloud](https://www.ycloud.com) | WhatsApp | Tarifa de Meta por mensaje |
| Shopify | Tu tienda | La que ya pagas |
| [Claude Code](https://claude.com/claude-code) | Tu ayudante para instalar y cambiar cosas | Tu plan de Claude |

Dónde sacar cada llave, clic por clic: [`docs/CUENTAS.md`](docs/CUENTAS.md).

## Cómo se instala

1. Arriba en esta página: **Use this template → Create a new repository**. Ponlo **privado**: tus cambios son tuyos.
2. Descárgalo a tu computador y ábrelo con Claude Code.
3. Copia `.env.ejemplo` como `.env.local` y pega tus llaves ([`docs/CUENTAS.md`](docs/CUENTAS.md)).
4. En la terminal:

```bash
./instalar   # ~1 minuto. Deja todo funcionando y te dice la dirección de tus pantallas
./probar     # simula clientes y te dice si la IA contesta y cuánto costó
```

En Windows: `npm run instalar` y `npm run probar`.

¿Quieres verlo antes de instalar? Abre `pantallas/index.html#demo` en tu navegador: es el CRM con datos de ejemplo.

## Si algo falla

1. Corre `./salud`: un semáforo te dice qué está mal.
2. Busca el síntoma en [`docs/PREGUNTAS_FRECUENTES.md`](docs/PREGUNTAS_FRECUENTES.md).
3. Pídele a Claude: *"Tengo este problema: (lo que ves). Revisa las preguntas frecuentes y ./salud antes de cambiar nada. Explícame la causa en simple y propón el arreglo."*

## Lo que hay adentro

| Ruta | Qué es |
|---|---|
| [`PLANO.md`](PLANO.md) | Cómo está hecho el CRM y sus reglas de oro |
| `supabase/` | La base de datos (13 tablas) y el motor (8 funciones) |
| `pantallas/` | Bandeja, contactos, flujos, plantillas, conocimiento, salud y ajustes |
| `scripts/` | Lo que hacen `./instalar`, `./probar`, `./salud` y `./actualizar` |
| `docs/` | Guía visual de la clase, cuentas, preguntas frecuentes y el estado de tu instalación |

## Mejoras

Cuando la plantilla tenga mejoras, en tu copia corre `./actualizar`. No toca tu conocimiento, tus flujos ni tus llaves.
