-- Estadísticas automáticas desde Zernio (LinkedIn, YouTube e Instagram).
-- Solo cuentas de AVANIA: las de perfiles de clientes de Avania Setex («setex-…») no se leen nunca (src/zernio.js).

-- Cuentas de redes que ve la clave de Zernio. «leer» y «canal» se eligen en Ajustes → Zernio.
create table if not exists social_accounts (
  id text primary key,                       -- _id de la cuenta en Zernio
  platform text not null,                    -- linkedin | youtube | instagram
  name text not null,
  profile_name text,
  leer boolean not null default true,
  channel text,                              -- canal de Contenidos al que suma (seguidores y piezas)
  followers numeric,
  followers_growth numeric,                  -- variación de seguidores en los últimos 30 días
  synced_at timestamptz,
  created_at timestamptz not null default now()
);

-- Seguidores por cuenta y día.
create table if not exists social_followers (
  account_id text not null references social_accounts(id) on delete cascade,
  on_date date not null,
  followers numeric not null,
  primary key (account_id, on_date)
);

-- Publicaciones con sus métricas (las publicadas en el último año).
create table if not exists social_posts (
  id text primary key,                       -- _id de la publicación en Zernio
  account_id text not null references social_accounts(id) on delete cascade,
  platform text not null,
  published_at timestamptz,
  url text,
  content text,
  impressions numeric, reach numeric, views numeric, likes numeric, comments numeric,
  shares numeric, saves numeric, clicks numeric, engagement_rate numeric,
  piece_id uuid references pieces(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists social_posts_account on social_posts (account_id, published_at desc);
