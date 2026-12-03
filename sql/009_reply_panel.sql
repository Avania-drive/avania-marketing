-- Avania Reply (3-dic-2026): la ficha lleva al panel (/dashboard; si no has entrado, a la pantalla de acceso), no a la
-- portada promocional del proyecto original.
update apps set url = 'https://reply.goavania.com/dashboard' where slug = 'reply' and url = 'https://reply.goavania.com';
