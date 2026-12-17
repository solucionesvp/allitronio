-- ════════════════════════════════════════════════════════════════════════════
-- Allitron · Panel interno — base completa en UN solo proyecto de Supabase
-- Proyecto: allitron-panel (organización Allitron). Generado 2026-12-17.
-- Junta, en orden: Agenda (reuniones) → Cobros (+v2) → Finanzas (+002…005)
-- y al final cierra Finanzas con RLS. Correr COMPLETO una vez en el SQL Editor.
-- Es idempotente (se puede volver a correr sin duplicar).
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ┌──────────────────────────────────────────────────────────────────────────
-- │ reuniones-schema.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ════════════════════════════════════════════════════════════════════════════
-- Allitron · Sistema de reuniones — esquema v1
-- Correr completo en el SQL Editor del proyecto Supabase de reuniones
-- (proyecto SEPARADO del de finanzas). Es idempotente: se puede correr de nuevo.
--
-- Seguridad: todas las tablas tienen RLS activado y SIN políticas. La llave
-- anon/publicable no puede leer ni escribir nada; solo el servidor (service
-- role key, nunca expuesta al navegador) accede a los datos.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists btree_gist;

-- ── Anfitriones (quienes atienden las reuniones) ────────────────────────────
create table if not exists anfitriones (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null,
  nombre        text not null,
  email         text,
  whatsapp      text,
  enlace_video  text,                                  -- sala fija de Meet/Zoom
  zona_horaria  text not null default 'America/Mazatlan',
  activo        boolean not null default false,        -- se activa al completar datos
  creado_en     timestamptz not null default now()
);

-- ── Catálogo: un "producto de reunión" por producto/servicio ───────────────
create table if not exists productos_reunion (
  id                  uuid primary key default gen_random_uuid(),
  slug                text unique not null,
  nombre              text not null,
  descripcion         text,
  duracion_min        integer not null check (duracion_min between 10 and 240),
  buffer_min          integer not null default 0 check (buffer_min between 0 and 120),
  costo_mxn           numeric(10,2),
  mostrar_costo       boolean not null default false,
  permite_presencial  boolean not null default true,
  permite_video       boolean not null default true,
  activo              boolean not null default false,
  orden               integer not null default 0,
  creado_en           timestamptz not null default now()
);

create table if not exists producto_anfitriones (
  producto_id   uuid not null references productos_reunion(id) on delete cascade,
  anfitrion_id  uuid not null references anfitriones(id) on delete cascade,
  prioridad     integer not null default 0,            -- menor = se asigna primero
  primary key (producto_id, anfitrion_id)
);

-- ── Disponibilidad semanal (en la zona horaria del anfitrión) ──────────────
create table if not exists disponibilidad_semanal (
  id            uuid primary key default gen_random_uuid(),
  anfitrion_id  uuid not null references anfitriones(id) on delete cascade,
  dia_semana    smallint not null check (dia_semana between 0 and 6),  -- 0 = domingo
  hora_inicio   time not null,
  hora_fin      time not null,
  check (hora_fin > hora_inicio)
);
create index if not exists disponibilidad_anfitrion_idx on disponibilidad_semanal (anfitrion_id);

-- ── Bloqueos puntuales (vacaciones, juntas, etc.). anfitrion_id null = todos
create table if not exists bloqueos (
  id            uuid primary key default gen_random_uuid(),
  anfitrion_id  uuid references anfitriones(id) on delete cascade,
  inicio        timestamptz not null,
  fin           timestamptz not null,
  motivo        text,
  creado_en     timestamptz not null default now(),
  check (fin > inicio)
);
create index if not exists bloqueos_rango_idx on bloqueos (inicio, fin);

-- ── Reuniones ───────────────────────────────────────────────────────────────
create table if not exists reuniones (
  id                     uuid primary key default gen_random_uuid(),
  producto_id            uuid not null references productos_reunion(id),
  producto_nombre        text not null,                 -- copia: el catálogo puede cambiar
  anfitrion_id           uuid not null references anfitriones(id),
  inicio                 timestamptz not null,
  fin                    timestamptz not null,
  modalidad              text not null check (modalidad in ('presencial','video')),
  estado                 text not null default 'confirmada'
                           check (estado in ('confirmada','cancelada','realizada','no_asistio')),
  origen                 text not null default 'cliente' check (origen in ('cliente','interno')),
  cliente_nombre         text not null,
  cliente_email          text not null,
  cliente_whatsapp       text,
  cliente_empresa        text,
  notas                  text,
  zona_cliente           text not null default 'America/Mazatlan',
  token                  text unique not null,          -- enlace privado de gestión
  secuencia              integer not null default 0,    -- sube al reprogramar/cancelar (ICS)
  acepta_comunicaciones  boolean not null default false,
  consentimiento_en      timestamptz,
  cancelada_por          text,
  motivo_cancelacion     text,
  creado_en              timestamptz not null default now(),
  actualizado_en         timestamptz not null default now(),
  check (fin > inicio),
  -- Candado real contra doble reserva: un anfitrión no puede tener dos
  -- reuniones confirmadas que se traslapen, ni siquiera con dos clientes
  -- reservando en el mismo milisegundo.
  constraint reuniones_sin_traslape
    exclude using gist (anfitrion_id with =, tstzrange(inicio, fin, '[)') with &&)
    where (estado = 'confirmada')
);
create index if not exists reuniones_inicio_idx on reuniones (inicio);
create index if not exists reuniones_estado_idx on reuniones (estado, inicio);

-- ── Recordatorios y seguimiento (los llena/envía la Fase 2) ────────────────
create table if not exists recordatorios (
  id            uuid primary key default gen_random_uuid(),
  reunion_id    uuid not null references reuniones(id) on delete cascade,
  tipo          text not null check (tipo in ('24h','2h','seguimiento','reagendar')),
  enviar_en     timestamptz not null,
  estado        text not null default 'pendiente' check (estado in ('pendiente','enviado','omitido','error')),
  enviado_en    timestamptz,
  error         text,
  unique (reunion_id, tipo)
);
create index if not exists recordatorios_pendientes_idx on recordatorios (estado, enviar_en);

-- ── Bitácora de correos ─────────────────────────────────────────────────────
create table if not exists email_log (
  id            uuid primary key default gen_random_uuid(),
  reunion_id    uuid references reuniones(id) on delete set null,
  tipo          text not null,
  destinatarios text[] not null default '{}',
  estado        text not null check (estado in ('enviado','error')),
  proveedor_id  text,
  error         text,
  creado_en     timestamptz not null default now()
);
create index if not exists email_log_reunion_idx on email_log (reunion_id, creado_en desc);

-- ── Intentos (límite de reservas por IP y de intentos de login del panel) ───
create table if not exists reuniones_intentos (
  id         bigint generated always as identity primary key,
  ip         text not null,
  tipo       text not null,                              -- 'reserva' | 'login_fallido'
  creado_en  timestamptz not null default now()
);
create index if not exists reuniones_intentos_idx on reuniones_intentos (ip, tipo, creado_en desc);

-- ── Ajustes generales ───────────────────────────────────────────────────────
create table if not exists ajustes (
  clave  text primary key,
  valor  jsonb not null
);

-- ── actualizado_en automático ───────────────────────────────────────────────
create or replace function set_actualizado_en() returns trigger as $$
begin new.actualizado_en = now(); return new; end;
$$ language plpgsql;

drop trigger if exists reuniones_actualizado on reuniones;
create trigger reuniones_actualizado before update on reuniones
  for each row execute function set_actualizado_en();

-- ── RLS cerrado ─────────────────────────────────────────────────────────────
alter table anfitriones            enable row level security;
alter table productos_reunion      enable row level security;
alter table producto_anfitriones   enable row level security;
alter table disponibilidad_semanal enable row level security;
alter table bloqueos               enable row level security;
alter table reuniones              enable row level security;
alter table recordatorios          enable row level security;
alter table email_log              enable row level security;
alter table reuniones_intentos     enable row level security;
alter table ajustes                enable row level security;

-- ── Datos iniciales ─────────────────────────────────────────────────────────
-- IMPORTANTE: todo arranca INACTIVO. Las duraciones son PROVISIONALES (30 min)
-- hasta que Lups y Alejandro las confirmen en el panel (/interno/reuniones).
insert into anfitriones (slug, nombre) values
  ('lups', 'Lups'),
  ('alejandro', 'Alejandro')
on conflict (slug) do nothing;

insert into productos_reunion (slug, nombre, duracion_min, orden) values
  ('general',          'Reunión con Allitron', 30, 0),
  ('domina-google',    'Domina Google',        30, 1),
  ('toma-tu-mercado',  'Toma tu Mercado',      30, 2),
  ('toma-el-volante',  'Toma el Volante',      30, 3),
  ('lazup',            'LAZUP',                30, 4),
  ('segundo-cerebro',  'Segundo Cerebro',      30, 5),
  ('allitron-90',      'Allitron 90',          30, 6)
on conflict (slug) do nothing;

-- Domicilio tomado del aviso de privacidad. CONFIRMAR que es donde se recibe a clientes.
insert into ajustes (clave, valor) values
  ('oficina', '{"direccion": "Calle Durango Sur 12, int. 1, Col. Centro, C.P. 63000, Tepic, Nayarit", "maps_url": null}')
on conflict (clave) do nothing;



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ cobros-schema.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ════════════════════════════════════════════════════════════════════════════
-- Allitron · Sistema de cobros y comprobantes — esquema v1
-- Correr en el SQL Editor del MISMO proyecto Supabase de reuniones, DESPUÉS de
-- reuniones-schema.sql (cada cobro puede ligarse a una cita). Es idempotente.
--
-- Seguridad: RLS activado y SIN políticas en todas las tablas; las funciones
-- solo las puede ejecutar service_role. La llave anon/publicable no puede leer,
-- escribir ni llamar nada: solo el servidor (service role, nunca en el navegador).
--
-- Dinero: el total se calcula en el servidor (src/lib/cobros/calculos.ts) y se
-- guarda; lo abonado y el saldo SIEMPRE se derivan de cobro_abonos. Las funciones
-- bloquean la fila del cobro, así dos abonos simultáneos no pueden pasarse del total.
-- ════════════════════════════════════════════════════════════════════════════

-- ── Cobros (un comprobante / nota de cobro) ─────────────────────────────────
create table if not exists cobros (
  id                uuid primary key default gen_random_uuid(),
  folio_num         bigint generated always as identity unique,
  cuenta_id         text not null default 'allitron',      -- listo para multi-negocio (SaaS)
  token             text unique not null,                  -- enlace público privado (192 bits)
  reunion_id        uuid references reuniones(id) on delete set null,
  estado            text not null default 'borrador'
                      check (estado in ('borrador','emitido','cancelado')),
  tipo_documento    text not null default 'nota'
                      check (tipo_documento in ('nota','recibo','factura')),
  fecha_emision     date not null default ((now() at time zone 'America/Mazatlan')::date),
  fecha_vencimiento date,

  cliente_nombre    text not null,
  cliente_email     text,
  cliente_telefono  text,
  cliente_direccion text,
  cliente_rfc       text,

  concepto          text,
  notas             text,
  metodo_pago       text,

  descuento_tipo    text not null default 'porcentaje' check (descuento_tipo in ('porcentaje','monto')),
  descuento_valor   numeric(12,2) not null default 0 check (descuento_valor >= 0),
  iva_activo        boolean not null default false,
  iva_porcentaje    numeric(5,2) not null default 16 check (iva_porcentaje between 0 and 100),
  subtotal          numeric(12,2) not null default 0 check (subtotal >= 0),
  descuento_monto   numeric(12,2) not null default 0 check (descuento_monto >= 0),
  iva_monto         numeric(12,2) not null default 0 check (iva_monto >= 0),
  total             numeric(12,2) not null default 0 check (total >= 0),

  -- Copia (snapshot) de quién emite y dónde pagar: si luego cambian los ajustes,
  -- los comprobantes ya enviados no se alteran.
  emisor            jsonb not null default '{}'::jsonb,
  banco             jsonb not null default '{}'::jsonb,
  mostrar_banco     boolean not null default true,

  creado_por        text,
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now()
);
create index if not exists cobros_estado_idx   on cobros (estado, creado_en desc);
create index if not exists cobros_reunion_idx  on cobros (reunion_id);
create index if not exists cobros_cuenta_idx   on cobros (cuenta_id, creado_en desc);

create table if not exists cobro_items (
  id           uuid primary key default gen_random_uuid(),
  cobro_id     uuid not null references cobros(id) on delete cascade,
  orden        integer not null default 0,
  descripcion  text not null,
  detalle      text,
  cantidad     numeric(10,2) not null check (cantidad > 0),
  precio       numeric(12,2) not null check (precio >= 0)
);
alter table cobro_items add column if not exists detalle text;
create index if not exists cobro_items_cobro_idx on cobro_items (cobro_id, orden);

create table if not exists cobro_enlaces (
  id        uuid primary key default gen_random_uuid(),
  cobro_id  uuid not null references cobros(id) on delete cascade,
  orden     integer not null default 0,
  titulo    text not null,
  url       text not null check (url ~* '^https://'),
  tipo      text not null default 'otro' check (tipo in ('pdf','imagen','otro'))
);
create index if not exists cobro_enlaces_cobro_idx on cobro_enlaces (cobro_id, orden);

-- Abonos: nunca se borran, se ANULAN (queda quién, cuándo y por qué).
create table if not exists cobro_abonos (
  id                uuid primary key default gen_random_uuid(),
  cobro_id          uuid not null references cobros(id) on delete cascade,
  fecha             date not null,
  concepto          text not null default 'Abono',
  metodo            text,
  monto             numeric(12,2) not null check (monto > 0),
  anulado_en        timestamptz,
  anulado_por       text,
  motivo_anulacion  text,
  creado_por        text,
  creado_en         timestamptz not null default now()
);
create index if not exists cobro_abonos_cobro_idx on cobro_abonos (cobro_id, fecha);

-- Bitácora de lo que pasa con cada cobro.
create table if not exists cobro_eventos (
  id         bigint generated always as identity primary key,
  cobro_id   uuid not null references cobros(id) on delete cascade,
  tipo       text not null,
  detalle    jsonb not null default '{}'::jsonb,
  persona    text,
  creado_en  timestamptz not null default now()
);
create index if not exists cobro_eventos_cobro_idx on cobro_eventos (cobro_id, creado_en desc);

-- Los correos de cobros usan la misma bitácora que reuniones.
alter table email_log add column if not exists cobro_id uuid references cobros(id) on delete set null;
create index if not exists email_log_cobro_idx on email_log (cobro_id, creado_en desc);

-- ── actualizado_en automático ───────────────────────────────────────────────
drop trigger if exists cobros_actualizado on cobros;
create trigger cobros_actualizado before update on cobros
  for each row execute function set_actualizado_en();

-- ── RLS cerrado ─────────────────────────────────────────────────────────────
alter table cobros         enable row level security;
alter table cobro_items    enable row level security;
alter table cobro_enlaces  enable row level security;
alter table cobro_abonos   enable row level security;
alter table cobro_eventos  enable row level security;

-- ════════════════════════════════════════════════════════════════════════════
-- Funciones atómicas (todo o nada). Los errores de negocio se lanzan como
-- excepciones con un código corto que el servidor traduce a mensajes.
-- ════════════════════════════════════════════════════════════════════════════

-- Crea o actualiza un cobro con sus renglones y enlaces en una sola transacción.
create or replace function cobro_guardar(
  p_id       uuid,
  p_datos    jsonb,
  p_items    jsonb,
  p_enlaces  jsonb,
  p_persona  text
) returns uuid
language plpgsql
as $$
declare
  v_id       uuid := p_id;
  v_estado   text;
  v_abonado  numeric(12,2);
  v_total    numeric(12,2) := coalesce((p_datos->>'total')::numeric, 0);
begin
  if v_id is null then
    insert into cobros (
      token, reunion_id, tipo_documento, fecha_emision, fecha_vencimiento,
      cliente_nombre, cliente_email, cliente_telefono, cliente_direccion, cliente_rfc,
      concepto, notas, metodo_pago,
      descuento_tipo, descuento_valor, iva_activo, iva_porcentaje,
      subtotal, descuento_monto, iva_monto, total,
      emisor, banco, mostrar_banco, creado_por
    ) values (
      p_datos->>'token',
      nullif(p_datos->>'reunion_id','')::uuid,
      coalesce(p_datos->>'tipo_documento','nota'),
      coalesce(nullif(p_datos->>'fecha_emision','')::date, (now() at time zone 'America/Mazatlan')::date),
      nullif(p_datos->>'fecha_vencimiento','')::date,
      p_datos->>'cliente_nombre',
      nullif(p_datos->>'cliente_email',''),
      nullif(p_datos->>'cliente_telefono',''),
      nullif(p_datos->>'cliente_direccion',''),
      nullif(p_datos->>'cliente_rfc',''),
      nullif(p_datos->>'concepto',''),
      nullif(p_datos->>'notas',''),
      nullif(p_datos->>'metodo_pago',''),
      coalesce(p_datos->>'descuento_tipo','porcentaje'),
      coalesce((p_datos->>'descuento_valor')::numeric, 0),
      coalesce((p_datos->>'iva_activo')::boolean, false),
      coalesce((p_datos->>'iva_porcentaje')::numeric, 16),
      coalesce((p_datos->>'subtotal')::numeric, 0),
      coalesce((p_datos->>'descuento_monto')::numeric, 0),
      coalesce((p_datos->>'iva_monto')::numeric, 0),
      v_total,
      coalesce(p_datos->'emisor', '{}'::jsonb),
      coalesce(p_datos->'banco', '{}'::jsonb),
      coalesce((p_datos->>'mostrar_banco')::boolean, true),
      p_persona
    ) returning id into v_id;
    insert into cobro_eventos (cobro_id, tipo, persona) values (v_id, 'creado', p_persona);
  else
    select estado into v_estado from cobros where id = v_id for update;
    if not found then raise exception 'no_encontrado'; end if;
    if v_estado = 'cancelado' then raise exception 'cancelado'; end if;

    select coalesce(sum(monto), 0) into v_abonado from cobro_abonos where cobro_id = v_id and anulado_en is null;
    if v_total < v_abonado then raise exception 'total_menor_a_abonos'; end if;

    update cobros set
      reunion_id        = nullif(p_datos->>'reunion_id','')::uuid,
      tipo_documento    = coalesce(p_datos->>'tipo_documento','nota'),
      fecha_emision     = coalesce(nullif(p_datos->>'fecha_emision','')::date, fecha_emision),
      fecha_vencimiento = nullif(p_datos->>'fecha_vencimiento','')::date,
      cliente_nombre    = p_datos->>'cliente_nombre',
      cliente_email     = nullif(p_datos->>'cliente_email',''),
      cliente_telefono  = nullif(p_datos->>'cliente_telefono',''),
      cliente_direccion = nullif(p_datos->>'cliente_direccion',''),
      cliente_rfc       = nullif(p_datos->>'cliente_rfc',''),
      concepto          = nullif(p_datos->>'concepto',''),
      notas             = nullif(p_datos->>'notas',''),
      metodo_pago       = nullif(p_datos->>'metodo_pago',''),
      descuento_tipo    = coalesce(p_datos->>'descuento_tipo','porcentaje'),
      descuento_valor   = coalesce((p_datos->>'descuento_valor')::numeric, 0),
      iva_activo        = coalesce((p_datos->>'iva_activo')::boolean, false),
      iva_porcentaje    = coalesce((p_datos->>'iva_porcentaje')::numeric, 16),
      subtotal          = coalesce((p_datos->>'subtotal')::numeric, 0),
      descuento_monto   = coalesce((p_datos->>'descuento_monto')::numeric, 0),
      iva_monto         = coalesce((p_datos->>'iva_monto')::numeric, 0),
      total             = v_total,
      emisor            = coalesce(p_datos->'emisor', '{}'::jsonb),
      banco             = coalesce(p_datos->'banco', '{}'::jsonb),
      mostrar_banco     = coalesce((p_datos->>'mostrar_banco')::boolean, true)
    where id = v_id;
    insert into cobro_eventos (cobro_id, tipo, persona) values (v_id, 'editado', p_persona);
  end if;

  delete from cobro_items where cobro_id = v_id;
  insert into cobro_items (cobro_id, orden, descripcion, detalle, cantidad, precio)
    select v_id, (e.ord - 1)::int, e.val->>'descripcion', nullif(e.val->>'detalle',''), (e.val->>'cantidad')::numeric, (e.val->>'precio')::numeric
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(val, ord);

  delete from cobro_enlaces where cobro_id = v_id;
  insert into cobro_enlaces (cobro_id, orden, titulo, url, tipo)
    select v_id, (e.ord - 1)::int, e.val->>'titulo', e.val->>'url', coalesce(nullif(e.val->>'tipo',''), 'otro')
    from jsonb_array_elements(coalesce(p_enlaces, '[]'::jsonb)) with ordinality as e(val, ord);

  return v_id;
end;
$$;

-- Registra un abono. Bloquea el cobro y NO permite pasarse del total.
create or replace function cobro_registrar_abono(
  p_cobro    uuid,
  p_fecha    date,
  p_concepto text,
  p_metodo   text,
  p_monto    numeric,
  p_persona  text
) returns uuid
language plpgsql
as $$
declare
  v_estado  text;
  v_total   numeric(12,2);
  v_abonado numeric(12,2);
  v_id      uuid;
begin
  if p_monto is null or p_monto <= 0 then raise exception 'monto_invalido'; end if;
  select estado, total into v_estado, v_total from cobros where id = p_cobro for update;
  if not found then raise exception 'no_encontrado'; end if;
  if v_estado <> 'emitido' then raise exception 'no_emitido'; end if;

  select coalesce(sum(monto), 0) into v_abonado from cobro_abonos where cobro_id = p_cobro and anulado_en is null;
  if v_abonado + p_monto > v_total then raise exception 'excede_saldo'; end if;

  insert into cobro_abonos (cobro_id, fecha, concepto, metodo, monto, creado_por)
    values (p_cobro, p_fecha, coalesce(nullif(p_concepto,''), 'Abono'), nullif(p_metodo,''), p_monto, p_persona)
    returning id into v_id;
  insert into cobro_eventos (cobro_id, tipo, detalle, persona)
    values (p_cobro, 'abono', jsonb_build_object('abono_id', v_id, 'monto', p_monto), p_persona);
  return v_id;
end;
$$;

-- Anula un abono (no lo borra).
create or replace function cobro_anular_abono(
  p_abono   uuid,
  p_motivo  text,
  p_persona text
) returns uuid
language plpgsql
as $$
declare
  v_cobro uuid;
  v_monto numeric(12,2);
begin
  select cobro_id, monto into v_cobro, v_monto from cobro_abonos where id = p_abono and anulado_en is null for update;
  if not found then raise exception 'abono_no_encontrado'; end if;
  perform 1 from cobros where id = v_cobro for update;
  update cobro_abonos set anulado_en = now(), anulado_por = p_persona, motivo_anulacion = nullif(p_motivo,'') where id = p_abono;
  insert into cobro_eventos (cobro_id, tipo, detalle, persona)
    values (v_cobro, 'abono_anulado', jsonb_build_object('abono_id', p_abono, 'monto', v_monto, 'motivo', nullif(p_motivo,'')), p_persona);
  return v_cobro;
end;
$$;

-- Cambia el estado: emitir (borrador → emitido) o cancelar.
create or replace function cobro_cambiar_estado(
  p_cobro   uuid,
  p_estado  text,
  p_persona text,
  p_motivo  text default null
) returns void
language plpgsql
as $$
declare
  v_estado  text;
  v_total   numeric(12,2);
  v_abonado numeric(12,2);
begin
  select estado, total into v_estado, v_total from cobros where id = p_cobro for update;
  if not found then raise exception 'no_encontrado'; end if;

  if p_estado = 'emitido' then
    if v_estado <> 'borrador' then raise exception 'estado_invalido'; end if;
    if v_total <= 0 then raise exception 'total_cero'; end if;
  elsif p_estado = 'cancelado' then
    if v_estado = 'cancelado' then raise exception 'estado_invalido'; end if;
    select coalesce(sum(monto), 0) into v_abonado from cobro_abonos where cobro_id = p_cobro and anulado_en is null;
    if v_abonado > 0 then raise exception 'tiene_abonos'; end if;
  else
    raise exception 'estado_invalido';
  end if;

  update cobros set estado = p_estado where id = p_cobro;
  insert into cobro_eventos (cobro_id, tipo, detalle, persona)
    values (p_cobro, p_estado, jsonb_build_object('motivo', nullif(p_motivo,'')), p_persona);
end;
$$;

-- Solo el servidor (service_role) puede ejecutarlas; anon/authenticated no.
revoke all on function cobro_guardar(uuid, jsonb, jsonb, jsonb, text)               from public, anon, authenticated;
revoke all on function cobro_registrar_abono(uuid, date, text, text, numeric, text) from public, anon, authenticated;
revoke all on function cobro_anular_abono(uuid, text, text)                         from public, anon, authenticated;
revoke all on function cobro_cambiar_estado(uuid, text, text, text)                 from public, anon, authenticated;
grant execute on function cobro_guardar(uuid, jsonb, jsonb, jsonb, text)               to service_role;
grant execute on function cobro_registrar_abono(uuid, date, text, text, numeric, text) to service_role;
grant execute on function cobro_anular_abono(uuid, text, text)                         to service_role;
grant execute on function cobro_cambiar_estado(uuid, text, text, text)                 to service_role;

-- ── Ajustes por defecto del emisor (se editan desde /interno/cobros → Ajustes)
-- Quedan vacíos a propósito: los datos bancarios reales los captura el equipo.
insert into ajustes (clave, valor) values
  ('cobros', '{"emisor":{"nombre":"Allitron","logo_url":"","email":"","telefono":"","web":"","direccion":""},"banco":{"banco":"","beneficiario":"","cuenta":"","clabe":""},"iva_activo":false,"iva_porcentaje":16,"metodo_pago":"Transferencia bancaria","notas":"Gracias por tu confianza.","vence_dias":0}')
on conflict (clave) do nothing;



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ cobros-v2.sql
-- └──────────────────────────────────────────────────────────────────────────
-- Cobros v2: «qué incluye» por renglón. Idempotente; correr una vez en el SQL Editor.
alter table cobro_items add column if not exists detalle text;

create or replace function cobro_guardar(
  p_id       uuid,
  p_datos    jsonb,
  p_items    jsonb,
  p_enlaces  jsonb,
  p_persona  text
) returns uuid
language plpgsql
as $$
declare
  v_id       uuid := p_id;
  v_estado   text;
  v_abonado  numeric(12,2);
  v_total    numeric(12,2) := coalesce((p_datos->>'total')::numeric, 0);
begin
  if v_id is null then
    insert into cobros (
      token, reunion_id, tipo_documento, fecha_emision, fecha_vencimiento,
      cliente_nombre, cliente_email, cliente_telefono, cliente_direccion, cliente_rfc,
      concepto, notas, metodo_pago,
      descuento_tipo, descuento_valor, iva_activo, iva_porcentaje,
      subtotal, descuento_monto, iva_monto, total,
      emisor, banco, mostrar_banco, creado_por
    ) values (
      p_datos->>'token',
      nullif(p_datos->>'reunion_id','')::uuid,
      coalesce(p_datos->>'tipo_documento','nota'),
      coalesce(nullif(p_datos->>'fecha_emision','')::date, (now() at time zone 'America/Mazatlan')::date),
      nullif(p_datos->>'fecha_vencimiento','')::date,
      p_datos->>'cliente_nombre',
      nullif(p_datos->>'cliente_email',''),
      nullif(p_datos->>'cliente_telefono',''),
      nullif(p_datos->>'cliente_direccion',''),
      nullif(p_datos->>'cliente_rfc',''),
      nullif(p_datos->>'concepto',''),
      nullif(p_datos->>'notas',''),
      nullif(p_datos->>'metodo_pago',''),
      coalesce(p_datos->>'descuento_tipo','porcentaje'),
      coalesce((p_datos->>'descuento_valor')::numeric, 0),
      coalesce((p_datos->>'iva_activo')::boolean, false),
      coalesce((p_datos->>'iva_porcentaje')::numeric, 16),
      coalesce((p_datos->>'subtotal')::numeric, 0),
      coalesce((p_datos->>'descuento_monto')::numeric, 0),
      coalesce((p_datos->>'iva_monto')::numeric, 0),
      v_total,
      coalesce(p_datos->'emisor', '{}'::jsonb),
      coalesce(p_datos->'banco', '{}'::jsonb),
      coalesce((p_datos->>'mostrar_banco')::boolean, true),
      p_persona
    ) returning id into v_id;
    insert into cobro_eventos (cobro_id, tipo, persona) values (v_id, 'creado', p_persona);
  else
    select estado into v_estado from cobros where id = v_id for update;
    if not found then raise exception 'no_encontrado'; end if;
    if v_estado = 'cancelado' then raise exception 'cancelado'; end if;

    select coalesce(sum(monto), 0) into v_abonado from cobro_abonos where cobro_id = v_id and anulado_en is null;
    if v_total < v_abonado then raise exception 'total_menor_a_abonos'; end if;

    update cobros set
      reunion_id        = nullif(p_datos->>'reunion_id','')::uuid,
      tipo_documento    = coalesce(p_datos->>'tipo_documento','nota'),
      fecha_emision     = coalesce(nullif(p_datos->>'fecha_emision','')::date, fecha_emision),
      fecha_vencimiento = nullif(p_datos->>'fecha_vencimiento','')::date,
      cliente_nombre    = p_datos->>'cliente_nombre',
      cliente_email     = nullif(p_datos->>'cliente_email',''),
      cliente_telefono  = nullif(p_datos->>'cliente_telefono',''),
      cliente_direccion = nullif(p_datos->>'cliente_direccion',''),
      cliente_rfc       = nullif(p_datos->>'cliente_rfc',''),
      concepto          = nullif(p_datos->>'concepto',''),
      notas             = nullif(p_datos->>'notas',''),
      metodo_pago       = nullif(p_datos->>'metodo_pago',''),
      descuento_tipo    = coalesce(p_datos->>'descuento_tipo','porcentaje'),
      descuento_valor   = coalesce((p_datos->>'descuento_valor')::numeric, 0),
      iva_activo        = coalesce((p_datos->>'iva_activo')::boolean, false),
      iva_porcentaje    = coalesce((p_datos->>'iva_porcentaje')::numeric, 16),
      subtotal          = coalesce((p_datos->>'subtotal')::numeric, 0),
      descuento_monto   = coalesce((p_datos->>'descuento_monto')::numeric, 0),
      iva_monto         = coalesce((p_datos->>'iva_monto')::numeric, 0),
      total             = v_total,
      emisor            = coalesce(p_datos->'emisor', '{}'::jsonb),
      banco             = coalesce(p_datos->'banco', '{}'::jsonb),
      mostrar_banco     = coalesce((p_datos->>'mostrar_banco')::boolean, true)
    where id = v_id;
    insert into cobro_eventos (cobro_id, tipo, persona) values (v_id, 'editado', p_persona);
  end if;

  delete from cobro_items where cobro_id = v_id;
  insert into cobro_items (cobro_id, orden, descripcion, detalle, cantidad, precio)
    select v_id, (e.ord - 1)::int, e.val->>'descripcion', nullif(e.val->>'detalle',''), (e.val->>'cantidad')::numeric, (e.val->>'precio')::numeric
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(val, ord);

  delete from cobro_enlaces where cobro_id = v_id;
  insert into cobro_enlaces (cobro_id, orden, titulo, url, tipo)
    select v_id, (e.ord - 1)::int, e.val->>'titulo', e.val->>'url', coalesce(nullif(e.val->>'tipo',''), 'otro')
    from jsonb_array_elements(coalesce(p_enlaces, '[]'::jsonb)) with ordinality as e(val, ord);

  return v_id;
end;
$$;

grant execute on function cobro_guardar(uuid, jsonb, jsonb, jsonb, text)               to service_role;



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ finanzas-schema.sql (sin histórico)
-- └──────────────────────────────────────────────────────────────────────────
-- ── Control Financiero Allitron — esquema Supabase ──────────────────────────
-- Ejecutar una sola vez en el SQL Editor del proyecto de Supabase nuevo
-- (creado en la cuenta de Alejandro). Crea las tablas y carga el histórico
-- de Lazup CRM ya reconstruido con Lups (corte 28-ago-2026).

create table if not exists finanzas_movimientos (
  id uuid primary key default gen_random_uuid(),
  orden integer not null default 0,
  proyecto text not null,
  concepto text not null,
  fecha text not null,
  monto numeric not null,
  moneda text not null check (moneda in ('USD', 'MXN')),
  quien_pago text not null check (quien_pago in ('Lups', 'Alejandro', 'Miki')),
  estado text not null check (estado in ('Pagado', 'Recurrente activo', 'Proyectado')),
  notas text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists finanzas_config (
  id integer primary key default 1,
  tipo_cambio numeric not null default 16.95
);

insert into finanzas_config (id, tipo_cambio) values (1, 16.95)
  on conflict (id) do nothing;

-- Mantiene updated_at fresco en cada edición.
create or replace function finanzas_set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists finanzas_movimientos_updated_at on finanzas_movimientos;
create trigger finanzas_movimientos_updated_at
  before update on finanzas_movimientos
  for each row execute function finanzas_set_updated_at();

-- (Semilla histórica de Lazup CRM omitida: la base nueva arranca limpia; Lups captura los datos.)




-- ┌──────────────────────────────────────────────────────────────────────────
-- │ finanzas-migration-002-catalogo.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ── Control Financiero Allitron — migración 002: catálogo dinámico ─────────
-- Ejecutar una sola vez, después de finanzas-schema.sql. No borra nada de
-- finanzas_movimientos; solo agrega columnas/tablas y rellena proyecto_id.
-- Respaldo del histórico previo: Excel "Control Financiero..." en el vault.

-- 1) Catálogo de proyectos/productos/servicios/eventos/activos de socios ----
create table if not exists finanzas_proyectos (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  nombre text not null,
  tipo text not null check (tipo in ('producto', 'evento', 'activo_socio')),
  propietario_inversion text not null check (propietario_inversion in ('Lups', 'Alejandro', 'Allitron', 'Miki', 'Mixto')),
  descripcion text default '',
  -- Estimado manual de gasto recurrente mensual, en MXN, para proyecciones.
  -- Es un dato que el admin captura a criterio (no se infiere de movimientos
  -- históricos, que no vienen desglosados por mes). 0/NULL = sin proyección.
  recurrente_mensual_mxn numeric default 0,
  activo boolean not null default true,
  orden integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists finanzas_proyectos_updated_at on finanzas_proyectos;
create trigger finanzas_proyectos_updated_at
  before update on finanzas_proyectos
  for each row execute function finanzas_set_updated_at();

insert into finanzas_proyectos (slug, nombre, tipo, propietario_inversion, descripcion, orden) values
  ('lazup-crm', 'Lazup CRM', 'producto', 'Lups', 'CRM propio de Lázaro Marketing, en desarrollo desde nov-2024.', 1),
  ('segundo-cerebro', 'Segundo Cerebro', 'producto', 'Lups', 'Asistente de IA por Telegram.', 2),
  ('maps-2', 'MAPS 2.0', 'producto', 'Lups', 'Producto de presencia digital local.', 3),
  ('motor-captacion', 'Motor de Captación', 'producto', 'Lups', 'Servicio de captación / seguimiento de campañas.', 4),
  ('allitron', 'Allitron', 'producto', 'Mixto', 'Proyecto conjunto Lups + Alejandro.', 5),
  ('evento-nayarit-innovador', 'Evento Nayarit Innovador', 'evento', 'Mixto', 'Evento propio de Allitron.', 6),
  ('edificio-hub-allitron', 'Edificio / Hub Allitron (activo de Alejandro)', 'activo_socio', 'Alejandro',
    'Renta, remodelación, pintura y todo lo invertido por Alejandro en el inmueble del hub. Independiente de la inversión de Lups en productos: Lups no usa este espacio como su centro de trabajo.', 100)
on conflict (slug) do nothing;

-- 2) Catálogo de servicios activos (valor, periodicidad, clientes en bruto) -
create table if not exists finanzas_servicios (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid references finanzas_proyectos(id) on delete set null,
  nombre text not null,
  valor numeric not null default 0,
  moneda text not null default 'MXN' check (moneda in ('USD', 'MXN')),
  periodicidad text not null default 'mensual' check (periodicidad in ('mensual', 'anual', 'unico')),
  clientes_activos integer not null default 0,
  notas text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists finanzas_servicios_updated_at on finanzas_servicios;
create trigger finanzas_servicios_updated_at
  before update on finanzas_servicios
  for each row execute function finanzas_set_updated_at();

-- 3) Migrar finanzas_movimientos.proyecto (texto libre) a proyecto_id (FK) --
alter table finanzas_movimientos add column if not exists proyecto_id uuid references finanzas_proyectos(id);

update finanzas_movimientos m
set proyecto_id = p.id
from finanzas_proyectos p
where m.proyecto_id is null and p.nombre = m.proyecto;

-- Cualquier movimiento cuyo texto no haya hecho match (no debería quedar
-- ninguno con el catálogo de arriba) se deja visible para revisión manual:
-- select * from finanzas_movimientos where proyecto_id is null;

-- Se conserva la columna de texto original como respaldo/legado, ya no se
-- usa para nada nuevo — evita perder trazabilidad si algo no migró bien.
alter table finanzas_movimientos rename column proyecto to proyecto_legacy;

create index if not exists finanzas_movimientos_proyecto_id_idx on finanzas_movimientos (proyecto_id);



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ finanzas-migration-003-recuperacion.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ── Control Financiero Allitron — migración 003: recuperación de inversión ─
-- Agrega los supuestos de recuperación por proyecto (precio que se cobra
-- por cliente al mes y meta de clientes) para poder calcular en el
-- dashboard cuántos clientes/meses/años se necesitan para recuperar lo
-- invertido en cada producto. No borra ni toca nada existente.

alter table finanzas_proyectos
  add column if not exists precio_recuperacion_mensual numeric default 0,
  add column if not exists meta_clientes_recuperacion integer default 0;

comment on column finanzas_proyectos.precio_recuperacion_mensual is
  'Precio mensual que se cobra por cliente de este producto/servicio, usado para calcular la recuperación de la inversión. Dato que captura el admin a criterio.';
comment on column finanzas_proyectos.meta_clientes_recuperacion is
  'Número de clientes activos que se usa como punto de partida del cálculo de recuperación (se puede simular con otros valores en el dashboard sin guardar).';



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ finanzas-migration-004-seguridad.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ── Control Financiero Allitron — migración 004: rate limiting + auditoría ─
-- No toca tablas existentes. Agrega:
--   1) finanzas_intentos_login — bloqueo temporal tras varios códigos
--      incorrectos desde la misma IP.
--   2) finanzas_auditoria — quién hizo qué y cuándo (crear/editar/eliminar)
--      en movimientos, proyectos, servicios y configuración.

create table if not exists finanzas_intentos_login (
  ip text primary key,
  intentos_fallidos integer not null default 0,
  ultimo_intento timestamptz not null default now(),
  bloqueado_hasta timestamptz
);

create table if not exists finanzas_auditoria (
  id uuid primary key default gen_random_uuid(),
  momento timestamptz not null default now(),
  persona text not null,
  accion text not null check (accion in ('crear', 'editar', 'eliminar', 'archivar', 'cambiar_fx')),
  entidad text not null check (entidad in ('movimiento', 'proyecto', 'servicio', 'config')),
  entidad_id text,
  detalle text default '',
  ip text default ''
);

create index if not exists finanzas_auditoria_momento_idx on finanzas_auditoria (momento desc);



-- ┌──────────────────────────────────────────────────────────────────────────
-- │ finanzas-migration-005-notas.sql
-- └──────────────────────────────────────────────────────────────────────────
-- ── Control Financiero Allitron — migración 005: pendientes / notas ────────
-- Cajón de temas abiertos que no encajan en un movimiento (fiscal, legal,
-- operativo, etc.) para que se puedan ir agregando cosas sin tener que
-- tocar código cada vez. No es asesoría fiscal/legal — es solo una lista
-- de pendientes a resolver con quien corresponda (contador, abogado, etc.).

create table if not exists finanzas_notas (
  id uuid primary key default gen_random_uuid(),
  categoria text not null check (categoria in ('fiscal', 'legal', 'operativo', 'producto', 'otro')),
  titulo text not null,
  detalle text default '',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_proceso', 'resuelto')),
  creado_por text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists finanzas_notas_updated_at on finanzas_notas;
create trigger finanzas_notas_updated_at
  before update on finanzas_notas
  for each row execute function finanzas_set_updated_at();

create index if not exists finanzas_notas_estado_idx on finanzas_notas (estado);

-- Permite que la bitácora de auditoría también registre acciones sobre
-- "nota" (antes solo aceptaba movimiento/proyecto/servicio/config).
alter table finanzas_auditoria drop constraint if exists finanzas_auditoria_entidad_check;
alter table finanzas_auditoria add constraint finanzas_auditoria_entidad_check
  check (entidad in ('movimiento', 'proyecto', 'servicio', 'config', 'nota'));


-- ┌──────────────────────────────────────────────────────────────────────────
-- │ Seguridad extra: Finanzas cerrado con RLS
-- └──────────────────────────────────────────────────────────────────────────
-- Las tablas de Finanzas no tenían RLS. La app solo usa la llave service_role
-- desde el servidor (que ignora RLS), así que activarlo no rompe nada y evita
-- que la llave pública (anon), que el inicio de sesión usará en el navegador,
-- pueda leer o escribir dinero.
alter table finanzas_movimientos     enable row level security;
alter table finanzas_config          enable row level security;
alter table finanzas_proyectos       enable row level security;
alter table finanzas_servicios       enable row level security;
alter table finanzas_intentos_login  enable row level security;
alter table finanzas_auditoria       enable row level security;
alter table finanzas_notas           enable row level security;


-- ┌──────────────────────────────────────────────────────────────────────────
-- │ Permisos de la API (proyecto creado SIN "acceso automático a la API")
-- └──────────────────────────────────────────────────────────────────────────
-- Solo el servidor (llave service_role) puede leer y escribir. La llave
-- pública (anon) y los usuarios con sesión (authenticated) NO reciben acceso
-- a ninguna tabla: lo que necesiten se abrirá tabla por tabla, a propósito.
grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- Comprobación: debe listar 0 tablas públicas sin RLS.
select tablename as tabla_sin_rls from pg_tables
where schemaname = 'public' and rowsecurity = false;
