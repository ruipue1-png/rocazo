-- CRM E2E · migración única de arranque
-- 13 tablas, seguridad por equipo, flujos y conocimiento de ejemplo.
-- Ver PLANO.md, sección 4.

-- ============================================================
-- Utilidades
-- ============================================================
create or replace function public.tocar_actualizado() returns trigger
language plpgsql as $$
begin
  new.actualizado = now();
  return new;
end $$;

-- ============================================================
-- 1. negocio (una sola fila)
-- ============================================================
create table public.negocio (
  id int primary key default 1 check (id = 1),
  nombre text not null default 'Mi tienda',
  rubro text,
  tienda_url text,
  dueno_email text,
  tono text not null default 'Cercano, claro y breve. Trato de tú. Sin emojis de más.',
  horario_atencion jsonb not null default '{"dias":[1,2,3,4,5,6],"desde":"09:00","hasta":"20:00"}',
  zona_horaria text not null default 'America/Santiago',
  modelo_ia text not null default 'anthropic/claude-haiku-5.5',
  esfuerzo_ia text not null default 'low' check (esfuerzo_ia in ('low', 'medium', 'high')),
  prompt_base text not null default
'Eres la persona que atiende los mensajes de la tienda. Tu trabajo es resolver dudas, ayudar a elegir y cerrar la venta con un link de carrito.
Antes de dar un precio, un stock o un link, usa buscar_producto. Para el estado de un pedido, usa consultar_pedido.
Si no sabes algo con certeza, no lo inventes: usa derivar_a_humano.',
  ia_activa boolean not null default true,
  codigo_pais text not null default '56',
  numero_prueba text,
  modo_prueba boolean not null default false,
  alerta_correo text,
  latidos jsonb not null default '{}',
  salud jsonb not null default '{}',
  cursores jsonb not null default '{}',
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
insert into public.negocio (id) values (1) on conflict do nothing;
create trigger negocio_actualizado before update on public.negocio
  for each row execute function public.tocar_actualizado();

-- ============================================================
-- 2. equipo (quién entra a las pantallas)
-- ============================================================
create table public.equipo (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  user_id uuid unique references auth.users(id) on delete set null,
  nombre text,
  rol text not null default 'agente' check (rol in ('dueno', 'agente')),
  activo boolean not null default true,
  creado timestamptz not null default now()
);

create or replace function public.es_equipo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipo where user_id = auth.uid() and activo);
$$;

create or replace function public.es_dueno() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.equipo where user_id = auth.uid() and activo and rol = 'dueno');
$$;

-- Quien entra con un correo invitado queda vinculado a su fila de equipo.
create or replace function public.vincular_equipo_desde_auth() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.equipo set user_id = new.id
   where lower(email) = lower(new.email) and user_id is null;
  return new;
end $$;
create trigger auth_vincular_equipo after insert on auth.users
  for each row execute function public.vincular_equipo_desde_auth();

create or replace function public.vincular_equipo_desde_invitacion() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email = lower(trim(new.email));
  if new.user_id is null then
    select id into new.user_id from auth.users where lower(email) = new.email limit 1;
  end if;
  return new;
end $$;
create trigger equipo_vincular before insert on public.equipo
  for each row execute function public.vincular_equipo_desde_invitacion();

-- ============================================================
-- 3. contactos
-- ============================================================
create table public.contactos (
  id uuid primary key default gen_random_uuid(),
  nombre text,
  telefono text unique,
  email text unique,
  shopify_id text unique,
  meli_id text unique,
  web_id text unique,
  origen text,
  etiquetas text[] not null default '{}',
  notas text,
  n_pedidos int not null default 0,
  total_compras numeric not null default 0,
  ultima_compra timestamptz,
  baja boolean not null default false,
  baja_motivo text,
  baja_en timestamptz,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create trigger contactos_actualizado before update on public.contactos
  for each row execute function public.tocar_actualizado();
create index contactos_busqueda on public.contactos (lower(coalesce(nombre, '')));

-- ============================================================
-- 4. conversaciones
-- ============================================================
create table public.conversaciones (
  id uuid primary key default gen_random_uuid(),
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  canal text not null check (canal in ('whatsapp', 'correo', 'web', 'meli')),
  estado text not null default 'ia' check (estado in ('ia', 'humano', 'cerrada')),
  ia_activa boolean not null default true,
  asignada_a uuid references public.equipo(id) on delete set null,
  ultimo_mensaje_en timestamptz,
  ultimo_entrante_en timestamptz,
  ventana_hasta timestamptz,
  no_leidos int not null default 0,
  hilo_externo text,
  resumen text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create unique index conversaciones_una_abierta
  on public.conversaciones (contacto_id, canal) where estado <> 'cerrada';
create index conversaciones_recientes on public.conversaciones (ultimo_mensaje_en desc nulls last);
create trigger conversaciones_actualizado before update on public.conversaciones
  for each row execute function public.tocar_actualizado();

-- ============================================================
-- 5. mensajes
-- ============================================================
create table public.mensajes (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid not null references public.conversaciones(id) on delete cascade,
  canal text not null,
  direccion text not null check (direccion in ('entra', 'sale')),
  autor text not null check (autor in ('cliente', 'ia', 'humano', 'flujo', 'sistema')),
  tipo text not null default 'texto',
  texto text,
  media_url text,
  plantilla text,
  id_externo text,
  estado_envio text check (estado_envio in ('pendiente', 'enviado', 'entregado', 'leido', 'fallido')),
  error text,
  meta jsonb not null default '{}',
  creado timestamptz not null default now(),
  unique (canal, id_externo)
);
create index mensajes_por_conversacion on public.mensajes (conversacion_id, creado);
create index mensajes_entrantes on public.mensajes (creado desc) where direccion = 'entra';

-- ============================================================
-- 6. pedidos y 7. carritos (desde Shopify)
-- ============================================================
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  contacto_id uuid references public.contactos(id) on delete set null,
  shopify_id text not null unique,
  numero text,
  total numeric,
  moneda text,
  productos jsonb not null default '[]',
  estado_pago text,
  estado_envio text,
  seguimiento_url text,
  entregado_en timestamptz,
  creado_en_shopify timestamptz,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index pedidos_por_contacto on public.pedidos (contacto_id, creado_en_shopify desc);
create trigger pedidos_actualizado before update on public.pedidos
  for each row execute function public.tocar_actualizado();

create table public.carritos (
  id uuid primary key default gen_random_uuid(),
  contacto_id uuid references public.contactos(id) on delete set null,
  shopify_checkout_id text not null unique,
  url_recuperacion text,
  total numeric,
  moneda text,
  productos jsonb not null default '[]',
  actualizado_en_shopify timestamptz,
  abandonado boolean not null default false,
  recuperado boolean not null default false,
  creado timestamptz not null default now()
);
create index carritos_pendientes on public.carritos (actualizado_en_shopify)
  where not abandonado and not recuperado;

-- ============================================================
-- 8. conocimiento
-- ============================================================
create table public.conocimiento (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  contenido text not null default '',
  siempre boolean not null default true,
  activo boolean not null default true,
  busqueda tsvector generated always as
    (to_tsvector('spanish', coalesce(titulo, '') || ' ' || coalesce(contenido, ''))) stored,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index conocimiento_busqueda on public.conocimiento using gin (busqueda);
create trigger conocimiento_actualizado before update on public.conocimiento
  for each row execute function public.tocar_actualizado();

-- ============================================================
-- 9. plantillas (espejo de YCloud)
-- ============================================================
create table public.plantillas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  idioma text not null default 'es',
  categoria text,
  estado text not null default 'pendiente',
  cuerpo text,
  variables int not null default 0,
  componentes jsonb,
  actualizado timestamptz not null default now(),
  unique (nombre, idioma)
);

-- ============================================================
-- 10. flujos y 11. flujo_ejecuciones
-- ============================================================
create table public.flujos (
  id uuid primary key default gen_random_uuid(),
  clave text unique,
  nombre text not null,
  descripcion text,
  disparador text not null check (disparador in
    ('lead_nuevo', 'carrito_abandonado', 'pedido_creado', 'pedido_entregado', 'manual')),
  pasos jsonb not null default '[]',
  salir_si text[] not null default '{compra,baja}',
  activo boolean not null default false,
  max_por_hora int not null default 60,
  solo_en_horario boolean not null default true,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create trigger flujos_actualizado before update on public.flujos
  for each row execute function public.tocar_actualizado();

create table public.flujo_ejecuciones (
  id uuid primary key default gen_random_uuid(),
  flujo_id uuid not null references public.flujos(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  ciclo text not null default '1',
  paso_actual int not null default 0,
  proximo_en timestamptz not null default now(),
  estado text not null default 'activa' check (estado in ('activa', 'terminada', 'salio', 'error')),
  contexto jsonb not null default '{}',
  historial jsonb not null default '[]',
  intentos int not null default 0,
  error text,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  unique (flujo_id, contacto_id, ciclo)
);
create index flujo_ejecuciones_vencidas on public.flujo_ejecuciones (proximo_en) where estado = 'activa';
create trigger flujo_ejecuciones_actualizado before update on public.flujo_ejecuciones
  for each row execute function public.tocar_actualizado();

-- ============================================================
-- 12. registro_ia y 13. eventos_sistema
-- ============================================================
create table public.registro_ia (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid references public.conversaciones(id) on delete set null,
  modelo text,
  tokens_entrada int not null default 0,
  tokens_salida int not null default 0,
  tokens_cache int not null default 0,
  costo_usd numeric(12, 6) not null default 0,
  herramientas jsonb not null default '[]',
  llamadas int not null default 1,
  duracion_ms int,
  resultado text check (resultado in ('respondio', 'derivo', 'mudo', 'error', 'omitido')),
  error text,
  creado timestamptz not null default now()
);
create index registro_ia_reciente on public.registro_ia (creado desc);

create table public.eventos_sistema (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('alerta', 'error', 'info')),
  origen text not null,
  detalle jsonb not null default '{}',
  creado timestamptz not null default now()
);
create index eventos_sistema_recientes on public.eventos_sistema (creado desc);

-- ============================================================
-- Seguridad: lee y escribe quien está activo en el equipo
-- ============================================================
alter table public.negocio enable row level security;
alter table public.equipo enable row level security;
alter table public.contactos enable row level security;
alter table public.conversaciones enable row level security;
alter table public.mensajes enable row level security;
alter table public.pedidos enable row level security;
alter table public.carritos enable row level security;
alter table public.conocimiento enable row level security;
alter table public.plantillas enable row level security;
alter table public.flujos enable row level security;
alter table public.flujo_ejecuciones enable row level security;
alter table public.registro_ia enable row level security;
alter table public.eventos_sistema enable row level security;

create policy negocio_ver on public.negocio for select to authenticated using (public.es_equipo());
create policy negocio_editar on public.negocio for update to authenticated
  using (public.es_dueno()) with check (public.es_dueno());

create policy equipo_ver on public.equipo for select to authenticated using (public.es_equipo());
create policy equipo_editar on public.equipo for all to authenticated
  using (public.es_dueno()) with check (public.es_dueno());

create policy contactos_equipo on public.contactos for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
create policy conversaciones_equipo on public.conversaciones for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
create policy mensajes_ver on public.mensajes for select to authenticated using (public.es_equipo());
create policy pedidos_ver on public.pedidos for select to authenticated using (public.es_equipo());
create policy carritos_ver on public.carritos for select to authenticated using (public.es_equipo());
create policy conocimiento_equipo on public.conocimiento for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
create policy plantillas_ver on public.plantillas for select to authenticated using (public.es_equipo());
create policy flujos_equipo on public.flujos for all to authenticated
  using (public.es_equipo()) with check (public.es_equipo());
create policy flujo_ejecuciones_ver on public.flujo_ejecuciones for select to authenticated using (public.es_equipo());
create policy registro_ia_ver on public.registro_ia for select to authenticated using (public.es_equipo());
create policy eventos_sistema_ver on public.eventos_sistema for select to authenticated using (public.es_equipo());

-- Los mensajes salientes los escribe solo el motor (función acciones): las pantallas no envían directo.

-- ============================================================
-- Resumen para la pantalla de Salud y el panel
-- ============================================================
create or replace function public.resumen_panel() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if not public.es_equipo() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'sin permiso';
  end if;
  select jsonb_build_object(
    'ultimo_entrante', (select max(creado) from mensajes where direccion = 'entra'),
    'entrantes_24h', (select count(*) from mensajes where direccion = 'entra' and creado > now() - interval '24 hours'),
    'fallidos_1h', (select count(*) from mensajes where estado_envio = 'fallido' and creado > now() - interval '1 hour'),
    'turnos_24h', (select count(*) from registro_ia where creado > now() - interval '24 hours' and resultado <> 'omitido'),
    'mudos_24h', (select count(*) from registro_ia where creado > now() - interval '24 hours' and resultado in ('mudo', 'error')),
    'gasto_hoy', (select coalesce(sum(costo_usd), 0) from registro_ia where creado >= date_trunc('day', now())),
    'gasto_mes', (select coalesce(sum(costo_usd), 0) from registro_ia where creado >= date_trunc('month', now())),
    'conversaciones_hoy', (select count(distinct conversacion_id) from registro_ia where creado >= date_trunc('day', now())),
    'en_humano', (select count(*) from conversaciones where estado = 'humano'),
    'sin_leer', (select coalesce(sum(no_leidos), 0) from conversaciones where estado <> 'cerrada'),
    'flujos_activos', (select count(*) from flujo_ejecuciones where estado = 'activa'),
    'tamano_base_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'latidos', (select latidos from negocio where id = 1),
    'salud', (select salud from negocio where id = 1)
  ) into r;
  return r;
end $$;

-- ============================================================
-- Contadores de compras del contacto (los mantiene la base)
-- ============================================================
create or replace function public.recalcular_compras() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cid uuid := coalesce(new.contacto_id, old.contacto_id);
begin
  if cid is not null then
    update contactos c set
      n_pedidos = s.n, total_compras = s.total, ultima_compra = s.ultima
    from (select count(*) n, coalesce(sum(total), 0) total, max(creado_en_shopify) ultima
            from pedidos where contacto_id = cid and coalesce(estado_pago, '') not in ('voided', 'refunded')) s
    where c.id = cid;
  end if;
  return null;
end $$;
create trigger pedidos_recalcular after insert or update or delete on public.pedidos
  for each row execute function public.recalcular_compras();

-- ============================================================
-- Tiempo real para la bandeja
-- ============================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.mensajes, public.conversaciones;
  end if;
end $$;

-- ============================================================
-- Datos de arranque: conocimiento de ejemplo y los 4 flujos (apagados)
-- ============================================================
insert into public.conocimiento (titulo, contenido, siempre) values
('Envíos', 'Escribe aquí cómo despachas: a qué zonas, en cuántos días hábiles, con qué courier, desde qué monto el envío es gratis y cómo se sigue un pedido.', true),
('Cambios y devoluciones', 'Escribe aquí tu política: plazo, en qué estado debe venir el producto, quién paga el envío y cómo se pide.', true),
('Lo que nunca debes decir', 'No prometas resultados del producto. No des plazos que no estén aquí. No ofrezcas descuentos que no existan. Los precios salen siempre de buscar_producto.', true);

insert into public.flujos (clave, nombre, descripcion, disparador, pasos, salir_si) values
('bienvenida', 'Bienvenida', 'A quien deja sus datos en la web y todavía no compra. Espera 15 minutos: quien está pagando también aparece como cliente nuevo.', 'lead_nuevo',
 '[{"tipo":"esperar","minutos":15},
   {"tipo":"condicion","si":"tiene_compras","entonces":"fin"},
   {"tipo":"enviar_plantilla","plantilla":"bienvenida","variables":["{nombre}"]},
   {"tipo":"esperar","dias":2},
   {"tipo":"condicion","si":"tiene_compras","entonces":"fin"},
   {"tipo":"enviar_plantilla","plantilla":"bienvenida_recordatorio","variables":["{nombre}"]}]',
 '{compra,baja}'),
('carrito', 'Carrito abandonado', 'Checkout sin pedido: el reloj lo detecta a los 60 minutos.', 'carrito_abandonado',
 '[{"tipo":"enviar_plantilla","plantilla":"carrito_abandonado","variables":["{nombre}","{carrito_url}"]},
   {"tipo":"esperar","horas":23},
   {"tipo":"condicion","si":"compro","entonces":"fin"},
   {"tipo":"enviar_plantilla","plantilla":"carrito_abandonado_2","variables":["{nombre}","{carrito_url}"]}]',
 '{compra,baja}'),
('postventa', 'Postventa', 'Tres días después de la entrega: ¿llegó bien?', 'pedido_entregado',
 '[{"tipo":"esperar","dias":3},
   {"tipo":"enviar_plantilla","plantilla":"postventa","variables":["{nombre}","{producto}"]}]',
 '{baja}'),
('recompra', 'Recompra', 'Antes de que se acabe el producto: día 24 y día 30 desde la entrega.', 'pedido_entregado',
 '[{"tipo":"esperar","dias":24},
   {"tipo":"condicion","si":"compro","entonces":"fin"},
   {"tipo":"enviar_plantilla","plantilla":"recompra","variables":["{nombre}","{producto}"]},
   {"tipo":"esperar","dias":6},
   {"tipo":"condicion","si":"compro","entonces":"fin"},
   {"tipo":"enviar_plantilla","plantilla":"recompra_2","variables":["{nombre}","{producto}"]}]',
 '{compra,baja}');

-- ============================================================
-- Motor: funciones internas (solo las usa el motor, nunca las pantallas)
-- ============================================================

-- Marca un mensaje entrante en su conversación, en un solo paso.
create or replace function public.marcar_entrante(p_conversacion uuid, p_resumen text, p_ventana boolean)
returns void language sql security definer set search_path = public as $$
  update conversaciones set
    ultimo_mensaje_en = now(),
    ultimo_entrante_en = now(),
    ventana_hasta = case when p_ventana then now() + interval '24 hours' else ventana_hasta end,
    no_leidos = no_leidos + 1,
    resumen = left(coalesce(p_resumen, ''), 140)
  where id = p_conversacion;
$$;

-- El reloj toma ejecuciones vencidas sin pisarse con otra vuelta del reloj.
create or replace function public.tomar_ejecuciones(p_limite int)
returns setof public.flujo_ejecuciones language sql security definer set search_path = public as $$
  update flujo_ejecuciones e set proximo_en = now() + interval '5 minutes'
  where e.id in (
    select id from flujo_ejecuciones
    where estado = 'activa' and proximo_en <= now()
    order by proximo_en
    limit p_limite
    for update skip locked)
  returning e.*;
$$;

-- Secretos guardados en la bóveda de Supabase (Vault).
create or replace function public.leer_secreto(p_nombre text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using p_nombre;
  return v;
exception when others then
  return null;
end $$;

create or replace function public.guardar_secreto(p_nombre text, p_valor text)
returns void language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  execute 'select id from vault.secrets where name = $1' into v_id using p_nombre;
  if v_id is null then
    execute 'select vault.create_secret($1, $2)' using p_valor, p_nombre;
  else
    execute 'select vault.update_secret($1, $2)' using v_id, p_valor;
  end if;
end $$;

-- El reloj de la base llama a una función del motor con la clave interna.
create or replace function public.llamar_funcion(p_nombre text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_url text; v_clave text; v_id bigint;
begin
  v_url := public.leer_secreto('crm_url');
  v_clave := public.leer_secreto('crm_clave');
  if v_url is null or v_clave is null then
    return null;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    into v_id
    using rtrim(v_url, '/') || '/functions/v1/' || p_nombre,
          jsonb_build_object('Content-Type', 'application/json', 'x-crm-clave', v_clave),
          '{}'::jsonb;
  return v_id;
end $$;

revoke all on function public.marcar_entrante(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.tomar_ejecuciones(int) from public, anon, authenticated;
revoke all on function public.leer_secreto(text) from public, anon, authenticated;
revoke all on function public.guardar_secreto(text, text) from public, anon, authenticated;
revoke all on function public.llamar_funcion(text) from public, anon, authenticated;
grant execute on function public.marcar_entrante(uuid, text, boolean) to service_role;
grant execute on function public.tomar_ejecuciones(int) to service_role;
grant execute on function public.leer_secreto(text) to service_role;
grant execute on function public.guardar_secreto(text, text) to service_role;
grant execute on function public.llamar_funcion(text) to service_role;
revoke all on function public.resumen_panel() from public, anon;

-- ============================================================
-- Relojes (pg_cron): el motor despierta solo
-- ============================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    execute $c$select cron.schedule('crm-reloj',  '* * * * *',    'select public.llamar_funcion(''reloj'')')$c$;
    execute $c$select cron.schedule('crm-correo', '*/2 * * * *',  'select public.llamar_funcion(''correo'')')$c$;
    execute $c$select cron.schedule('crm-meli',   '*/5 * * * *',  'select public.llamar_funcion(''meli'')')$c$;
    execute $c$select cron.schedule('crm-salud',  '*/15 * * * *', 'select public.llamar_funcion(''salud'')')$c$;
  end if;
end $$;
