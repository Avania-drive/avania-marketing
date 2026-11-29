-- Publicaciones programadas en Zernio (solo de las cuentas de AVANIA que se leen) para cruzarlas con el calendario.
create table if not exists social_scheduled (
  id text primary key,                 -- id del post en Zernio + ':' + cuenta
  account_id text not null references social_accounts(id) on delete cascade,
  platform text not null,
  scheduled_for timestamptz not null,
  title text,
  content text,
  piece_id uuid references pieces(id) on delete set null,
  synced_at timestamptz not null default now()
);
create index if not exists social_scheduled_piece on social_scheduled(piece_id);
