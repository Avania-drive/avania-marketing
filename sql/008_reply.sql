-- Avania Reply (3-dic-2026): aplicación externa en reply.goavania.com. Las apps pueden llevar un enlace propio (url):
-- si lo tienen, la ficha de Inicio y el menú la abren en una pestaña nueva en lugar de una pantalla de aquí.
alter table apps add column if not exists url text;
insert into apps (slug, name, description, position, url) values
  ('reply', 'Avania Reply', 'Respuestas automáticas a comentarios y mensajes de Instagram por palabra clave.', 3, 'https://reply.goavania.com')
on conflict (slug) do nothing;
