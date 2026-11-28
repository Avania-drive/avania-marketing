-- Estadísticas: más métricas por pieza (las que dan LinkedIn, YouTube e Instagram) y seguidores por canal.
-- Ya existían: views (vistas/reproducciones), interactions, contacts, retention.
alter table pieces add column if not exists impressions numeric;
alter table pieces add column if not exists reactions numeric;
alter table pieces add column if not exists comments numeric;
alter table pieces add column if not exists shares numeric;
alter table pieces add column if not exists clicks numeric;
alter table pieces add column if not exists watch_minutes numeric;
alter table pieces add column if not exists stats_at timestamptz;          -- cuándo se anotaron o trajeron los datos
alter table pieces add column if not exists stats_source text;             -- 'manual', 'linkedin', 'youtube', 'instagram'…

-- Seguidores de cada canal, un dato por día (a mano por ahora; luego, automático).
create table if not exists channel_stats (
  id uuid primary key default gen_random_uuid(),
  channel text not null,
  on_date date not null,
  followers numeric not null check (followers >= 0),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  unique (channel, on_date)
);

insert into apps (slug, name, description, position) values
  ('estadisticas', 'Estadísticas', 'Resultados por canal y por pieza: impresiones, vistas, interacciones, contactos y seguidores.', 2)
on conflict (slug) do nothing;
