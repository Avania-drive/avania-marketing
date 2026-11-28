# Avania Marketing

Panel con las aplicaciones de marketing de AVANIA, en https://marketing.goavania.com. Solo entra el equipo.
La primera aplicación es **Contenidos** (calendario de contenidos de AVANIA Clinical); vendrán más.
Las normas generales y la regla de los `.env` están en `/root/CLAUDE.md`: **los `.env` y `secrets/` no se leen nunca**.

## Producción

- PM2 `avania-marketing`, `127.0.0.1:3005`; Traefik: `/docker/traefik-asuj/dynamic/marketing.yml`.
- Base de datos: Postgres local (`/root/avania-db`), base `avania_marketing`, usuario `marketing_app`. Copia cada noche.
- Puesta en marcha (una vez, la hace Pascual porque crea el `.env`): `bash scripts/preparar.sh`.
- Migraciones en `sql/NNN_*.sql` (`npm run migrate`). Pruebas: `npm test`. Interfaz de prueba: `node test/demo.mjs`
  (base en memoria con las 59 piezas; entra con demo@avania.es / demo-clave-larga en http://127.0.0.1:3905).

## Cómo está montado

- Node 20+, Express, ESM, `pg` (mismo esqueleto que Avania Events: sesiones por cookie, roles super_admin/admin/member).
- `src/index.js` rutas · `src/pieces.js` campos de una pieza y paso a/desde Notion · `src/notion.js` sincronización.
- Front en `public/`: `app.js` (acceso, menú lateral, portada y rutas), `contenidos.js`, `admin.js`, `ui.js`, `marketing.css`.
- **Estilo**: el común de AVANIA (`avania-ui.css`, Inter + teal, menú `.av-*` como Space y Setex). Esa copia no se
  edita: se cambia `/root/avania-brand/avania-ui.css` y se ejecuta `sync.sh`. Lo propio va en `marketing.css`.
- **Aplicación nueva**: fila en la tabla `apps` (migración), entrada en el menú de `app.js`, archivo propio en `public/`
  y rutas con prefijo `/api/<app>/`.

## Contenidos y Notion

- Postgres es donde vive todo. La base de Notion «Calendario de contenidos» (`collection://424e76e6-16b3-81cf-960b-000b9e3b97f5`)
  se conecta en Ajustes → Notion con la clave de una integración interna; se guarda **cifrada** en `settings` (SECRETS_KEY).
- Con Notion conectado: cada cambio hecho aquí se sube al momento (solo los campos cambiados); si falla, la pieza queda
  `notion_pending` y se reintenta. Cada 10 min (y con «Traer de Notion») se sube lo pendiente y se trae todo:
  Notion pisa lo de aquí salvo lo pendiente; lo borrado en Notion se archiva aquí.
- `data/notion-inicial.json`: copia de las 59 piezas del 28-nov-2026 (`npm run importar`, no duplica).

## Cuidados

- Las pruebas usan PGlite y un Notion simulado: no tocan la base real ni Notion. No quitar eso.
- Nunca guardar la clave de Notion en el `.env` ni en el código.
- Bitácora: `bitacora.md`, una entrada con fecha por cambio, sin claves ni datos sensibles.
