-- Guion de cada pieza (2-dic-2026): la ficha nueva tiene una zona para pegarlo (y más adelante, generarlo con Claude).
-- Solo aquí, no en Notion. Se puede ejecutar más de una vez.
alter table pieces add column if not exists script text;
