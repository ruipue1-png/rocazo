# Prueba local del motor (solo para quien mantiene la plantilla)

Corre las 8 funciones contra un Postgres y un PostgREST de tu computador, con WhatsApp (YCloud),
Shopify, OpenRouter y el login simulados. No toca ninguna cuenta real ni gasta un peso.
33 escenarios: mensajes, ráfagas, duplicados, firmas falsas, bajas, IA sin saldo o muda,
carrito abandonado, recompra, plantillas no aprobadas, ventana de 24 h, permisos del equipo, chat web, correo y Mercado Libre.

Requisitos (Mac): `brew install deno postgresql@17 postgrest`

```bash
export LC_ALL=en_US.UTF-8
D=/tmp/crm-prueba && mkdir -p $D
/opt/homebrew/opt/postgresql@17/bin/initdb -D $D/data -U postgres --auth=trust -E UTF8
/opt/homebrew/opt/postgresql@17/bin/pg_ctl -D $D/data -o "-p 54329" -l $D/pg.log start
psql -h 127.0.0.1 -p 54329 -U postgres -f pruebas/supabase-simulado.sql
psql -h 127.0.0.1 -p 54329 -U postgres -f supabase/migrations/20261217000000_crm_e2e.sql
printf 'db-uri = "postgres://authenticator@127.0.0.1:54329/postgres"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "clave-local-de-pruebas-de-32-caracteres-o-mas"\nserver-port = 54330\n' > $D/postgrest.conf
postgrest $D/postgrest.conf &
deno run --no-lock --node-modules-dir=none --allow-all pruebas/local.ts
```

Para volver a empezar con la base limpia (por ejemplo, después de cambiar la migración):

```bash
psql -h 127.0.0.1 -p 54329 -U postgres -c "drop schema public cascade; create schema public;"
sed -n '18,21p' pruebas/supabase-simulado.sql | psql -h 127.0.0.1 -p 54329 -U postgres
psql -h 127.0.0.1 -p 54329 -U postgres -f supabase/migrations/20261217000000_crm_e2e.sql
pkill -USR1 -x postgrest   # que PostgREST relea las tablas
```

Revisar tipos del motor: `cd supabase/functions && deno check --no-lock --node-modules-dir=none */index.ts`
