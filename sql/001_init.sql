-- Avania Marketing: equipo, sesiones, ajustes, aplicaciones y la primera app (Contenidos).

create table if not exists team_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null default '',
  role text not null default 'member' check (role in ('super_admin', 'admin', 'member')),
  password_hash text not null,
  must_change_password boolean not null default true,
  active boolean not null default true,
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references team_users(id) on delete cascade,
  reports_until timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists sessions_user on sessions(user_id);

-- Ajustes generales. Las claves (p. ej. la de Notion) van cifradas con SECRETS_KEY, nunca en claro.
create table if not exists settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  secret text,
  updated_at timestamptz not null default now()
);

-- Las aplicaciones del panel (Contenidos es la primera). El menú y la portada salen de aquí.
create table if not exists apps (
  slug text primary key,
  name text not null,
  description text not null default '',
  position int not null default 0,
  active boolean not null default true
);
insert into apps (slug, name, description, position) values
  ('contenidos', 'Contenidos', 'Calendario de contenidos de AVANIA Clinical: YouTube, Instagram, LinkedIn y correos.', 1)
on conflict (slug) do nothing;

-- Contenidos: cada fila es una pieza (vídeo, reel, post, correo…). Avanza de Idea a Revisado.
create table if not exists pieces (
  id uuid primary key default gen_random_uuid(),
  notion_id text unique,                 -- id de la página en Notion (32 caracteres), si viene de allí
  title text not null,
  status text not null default 'Idea' check (status in ('Idea','Aprobada','Guion','Grabado','Editado','Programado','Publicado','Revisado')),
  format text,
  channel text,
  series text,
  publish_on date,
  my_task text,
  task_on date,
  published_url text,
  drive_url text,
  copy text,
  result text,
  views numeric,
  interactions numeric,
  contacts numeric,
  retention numeric,                     -- 0..1 (porcentaje)
  result_notes text,
  parent_id uuid references pieces(id) on delete set null,   -- «Sale de»: la pieza madre (un vídeo largo, un post…)
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  notion_edited_at timestamptz,          -- última edición en Notion que se trajo
  notion_pending boolean not null default false   -- cambio hecho aquí que falta subir a Notion
);
create index if not exists pieces_publish on pieces(publish_on);
create index if not exists pieces_task on pieces(task_on);
create index if not exists pieces_parent on pieces(parent_id);

-- Historial sencillo de cambios en las piezas (quién, qué y cuándo).
create table if not exists piece_log (
  id bigserial primary key,
  piece_id uuid references pieces(id) on delete cascade,
  user_id uuid references team_users(id) on delete set null,
  what text not null,
  at timestamptz not null default now()
);
create index if not exists piece_log_piece on piece_log(piece_id, at desc);
