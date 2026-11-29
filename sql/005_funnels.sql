-- Campañas de correo leídas de AVANIA Funnels (solo la subcuenta de AVANIA) y su pieza de Contenidos.
create table if not exists email_campaigns (
  id text primary key,
  name text not null,
  status text,                 -- sent, scheduled, processing, draft, paused, cancelled, failed, archived
  campaign_type text,
  sent_on date,                -- día de envío (en Madrid) si ya salió
  created_at timestamptz,
  updated_at timestamptz,
  piece_id uuid references pieces(id) on delete set null,
  synced_at timestamptz not null default now()
);
create index if not exists email_campaigns_piece on email_campaigns(piece_id);
