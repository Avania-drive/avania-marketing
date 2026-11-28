# Avania Marketing

Panel de las aplicaciones de marketing de AVANIA (https://marketing.goavania.com). Primera aplicación: **Contenidos**.

## Contenidos

- **Tablero**: una columna por estado (Idea → Aprobada → Guion → Grabado → Editado → Programado → Publicado → Revisado).
  Las fichas se mueven con los botones o arrastrándolas.
- **Calendario**: lo que sale cada día (en el móvil, como agenda) y lo que aún no tiene fecha.
- **Correos**: la secuencia de correos del canal y el vídeo que anuncia cada uno. No se envía nada desde aquí.
- **Mis tareas**: lo siguiente que hay que hacer con cada pieza, por fecha; «Hecha» pasa la pieza al estado siguiente.
- Filtros por canal, formato y serie, y buscador. Ficha de cada pieza con todos los campos, resultados e historial.

## Datos

Todo se guarda en el Postgres del servidor (base `avania_marketing`). Si Notion está conectado (Ajustes → Notion),
los cambios se suben a la base «Calendario de contenidos» y cada 10 minutos se traen los de Notion.

## Puesta en marcha y mantenimiento

```bash
bash scripts/preparar.sh      # una sola vez: .env, tablas, piezas iniciales, PM2 y tu usuario
npm run migrate               # tras añadir un sql/NNN_*.sql
npm test                      # pruebas (base en memoria; no tocan nada real)
pm2 restart avania-marketing  # tras cambiar el servidor
```
