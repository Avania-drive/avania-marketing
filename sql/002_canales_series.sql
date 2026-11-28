-- Canales y series de Contenidos editables (antes fijos en el código). Se añaden desde la ficha o desde Ajustes.
create table if not exists options (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('canal', 'serie')),
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists options_kind_name on options (kind, lower(name));

insert into options (kind, name, position) values
  ('canal', 'YouTube Avania Clinical', 1), ('canal', 'YouTube Avania Funnels', 2), ('canal', 'Instagram', 3), ('canal', 'LinkedIn', 4), ('canal', 'Email', 5),
  ('serie', 'Clínica independiente frente a cadenas y aseguradoras', 1), ('serie', 'El primer contacto y la agenda', 2),
  ('serie', 'Presentar tratamientos y presupuestos con ética', 3), ('serie', 'Imagen y experiencia del paciente', 4), ('serie', 'El futuro de la clínica', 5)
on conflict do nothing;

-- Lo que ya usen las piezas y no esté en la lista, también entra.
insert into options (kind, name, position) select distinct 'canal', channel, 100 from pieces where channel is not null on conflict do nothing;
insert into options (kind, name, position) select distinct 'serie', series, 100 from pieces where series is not null on conflict do nothing;
