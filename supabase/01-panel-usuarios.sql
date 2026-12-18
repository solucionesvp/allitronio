-- ── Allitron · Panel — quién puede entrar ───────────────────────────────────
-- Tener cuenta en Supabase Auth NO basta: el correo debe estar aquí y activo.
-- Correr en el SQL Editor del proyecto allitron-panel. Idempotente.

create table if not exists panel_usuarios (
  email      text primary key check (email = lower(email)),
  persona    text not null check (persona in ('Lups', 'Alejandro')),
  activo     boolean not null default true,
  creado_en  timestamptz not null default now()
);

alter table panel_usuarios enable row level security;
revoke all on panel_usuarios from anon, authenticated;
grant all on panel_usuarios to service_role;

-- Dar de alta (cambiar los correos por los reales, en minúsculas):
-- insert into panel_usuarios (email, persona) values
--   ('correo-de-lups@ejemplo.com', 'Lups'),
--   ('correo-de-alejandro@ejemplo.com', 'Alejandro')
-- on conflict (email) do update set persona = excluded.persona, activo = true;

-- Quitar acceso a alguien sin borrar su cuenta:
-- update panel_usuarios set activo = false where email = '...';
