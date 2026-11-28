# Bitácora de Avania Marketing

## 28-nov-2026 · Proyecto nuevo y primera aplicación: Contenidos

- Proyecto `/root/avania-marketing` con el mismo esqueleto que Events (Express + Postgres local, acceso del equipo,
  roles, contraseña temporal, perfil con tema y color) y el estilo común de AVANIA (`avania-ui.css`, menú `.av-*`).
- Portada con las aplicaciones (tabla `apps`) y menú lateral: Inicio · Aplicaciones › Contenidos · Administración.
- Contenidos, a partir del HTML de Notion: tablero por estados (botones y arrastrar), calendario (agenda en móvil),
  correos, mis tareas, filtros (canal, formato, serie, buscador), ficha completa con resultados, derivadas e historial.
- Base `avania_marketing` (usuario `marketing_app`, sin contraseña hasta `scripts/preparar.sh`) creada en el Postgres
  local y añadida a la copia nocturna (`/root/avania-db/copia.sh`).
- Copia de las 59 piezas de Notion en `data/notion-inicial.json` (incluye serie, copy, archivo y relaciones «Sale de»).
- Sincronización con Notion: clave cifrada en `settings` desde Ajustes; subida al momento y bajada cada 10 min.
- Traefik: `marketing.yml` pasa de 127.0.0.1:8081 (vacío, daba 502) a 127.0.0.1:3005.
- `/root/avania-brand/sync.sh` copia también aquí (y apuntaba a `avania-setter-cloud`, que ya no existe: ahora `avania-setex`).
- Pruebas: 41 bien. Probado en Chromium (escritorio 1360, móvil 390 y oscuro) con `test/demo.mjs`.
- GitHub: el repo antiguo `Avania-Marketing` era la web avania.es (se publica en Vercel). Se renombró a `Avania-Web`
  y el proyecto está en un `Avania-Marketing` nuevo y privado, con su propia clave de despliegue. Copia del repo de la
  web en `/root/backups/avania-marketing-lovable-repo.git`.
- Pendiente: que Pascual ejecute `scripts/preparar.sh` y conectar Notion en Ajustes.
