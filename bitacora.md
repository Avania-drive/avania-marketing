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

## 28-nov-2026 (tarde) · Canales y series, calendario con tareas, avisos, correo diario y Estadísticas

- Canales y series editables (tabla `options`, sql/002): «+ Nuevo canal/serie…» al final del desplegable de la ficha
  (todo el equipo) y sección en Ajustes para añadir, renombrar (cambia también las piezas) y borrar si nadie lo usa.
  Lo nuevo que llegue de Notion entra solo en las listas. Mayúsculas indiferentes («instagram» = «Instagram»).
- Calendario: además de lo que se publica (color del formato), las tareas pendientes («Mi tarea» con fecha, pieza en
  Idea/Aprobada/Guion) con color por urgencia: atrasada, hoy, 1-2 días, más adelante. Selector Todo/Mis tareas/Publicaciones.
- Avisos: franja arriba en Contenidos (atrasadas, hoy y 2 próximos días, con botón «Hecha»), número rojo/naranja junto a
  «Contenidos» en el menú y resumen en Inicio.
- Correo de cada mañana (`src/resumen.js`): atrasadas, hoy, lo que se publica y los 2 días siguientes. Ajustes: activo,
  hora (08:00), destinatarios (vacío = superadministradores), fines de semana, vista previa (`?fecha=`) y prueba.
  Si no hay nada que contar no se manda; si falla, reintenta a los 30 min. Usa el buzón SMTP de Setex: falta que Pascual
  ejecute `scripts/correo.sh` (copia SMTP_* sin enseñarlos y reinicia).
- Estadísticas (app nueva, sql/003): cifras, comparación por canal, tabla por pieza ordenable, seguidores por canal
  (`channel_stats`). Métricas nuevas por pieza (impresiones, reacciones, comentarios, compartidos, clics, minutos vistos),
  a mano por ahora; no se suben a Notion.
- Revisado el «calendario vacío»: con los datos reales (copia de solo lectura) sí salen las publicaciones; noviembre no
  tiene tareas pendientes y la próxima es el 2-dic.
- Notion: la integración «Conectar Avania Marketing» da 404 porque la base no está compartida con ella.
- Pruebas: 78 bien. Probado en Chromium (escritorio, móvil y oscuro). Migraciones 002 y 003 aplicadas; reiniciado.

## 28-nov-2026 (noche) · Ajustes → Zernio

- Nueva tarjeta «Zernio» en Ajustes (solo administración) para pegar la clave de API (`sk_…`). Se guarda cifrada en
  `settings` (clave `zernio`), nunca en el `.env`; no se vuelve a enseñar. Botones «Guardar y comprobar» y «Desconectar».
- Al comprobar (`src/zernio.js`, `POST /api/ajustes/zernio/probar`): perfiles que ve la clave, cuentas de LinkedIn,
  YouTube e Instagram conectadas y si el plan incluye estadísticas (Zernio responde 402 si falta el extra «Analytics»).
  Avisa si la clave ve más de un perfil (debe ser una limitada al perfil «Avania Marketing», de solo lectura).
- Todavía no lee estadísticas: eso va en el siguiente paso, cuando estén conectadas las cuentas.
- Pruebas: 88 bien (Zernio simulado, sin salir a internet). Probado en Chromium, escritorio 1360 y móvil 390.

## 28-nov-2026 (noche) · Estadísticas automáticas desde Zernio

- Pascual pega una clave de Zernio que ve todo el equipo (también 6 perfiles de clientes de Avania Setex) y decide dejarla.
  Por eso el código **nunca lee ni guarda** cuentas de perfiles `setex-…` ni de perfiles que no reconoce (probado).
- sql/004: `social_accounts` (qué cuentas se leen y a qué canal suman), `social_followers` (seguidores por día) y
  `social_posts` (publicaciones del último año con impresiones, vistas, reacciones, comentarios, compartidos, clics).
- `syncZernio` cada 6 horas y con «Traer de Zernio» en Estadísticas. Los seguidores pasan a «Por canal» (fuente zernio)
  y, si el «Enlace publicado» de una pieza coincide con una publicación (YouTube por id, LinkedIn por número de actividad,
  Instagram por código), sus cifras pasan a la pieza (contactos y retención no se tocan).
- Estadísticas: bloque «Redes» con una tarjeta por cuenta (seguidores y variación a 30 días, publicaciones, impresiones
  o vistas, interacciones, mejor publicación) y las 10 publicaciones con más interacción del periodo.
- Ajustes → Zernio: tabla «Qué cuentas se leen» con canal y interruptor por cuenta.
- Pruebas: 106 bien. Probado en Chromium (escritorio 1360 y móvil 390).

## 28-nov-2026 (noche) · Canales de las redes

- Canal nuevo «LinkedIn Pascual Vila» (perfil personal); la página de AVANIA sigue en «LinkedIn». El YouTube
  «Pascual Vila | Marketing para Clínicas Dentales» suma a «YouTube Avania Clinical». Decisión de Pascual.
- LinkedIn y YouTube no dan histórico de seguidores: cada lectura guarda ahora la cifra del día para ir haciendo la serie.

## 28-nov-2026 (noche) · Estadísticas ordenadas y con colores

- Pantalla rehecha (la anterior mezclaba dos bloques de cifras que no cuadraban: Redes con datos y piezas a 0).
  Arriba: periodo (30 días, 90 días, este año, todo) y canal (botones; solo los canales con algo que enseñar).
  Debajo: resumen (seguidores y variación, publicaciones, impresiones o vistas, interacciones y su tasa, contactos)
  y tres pestañas:
  - **Resumen**: tabla por canal (cuentas, seguidores, publicaciones, alcance con barra, interacciones, tasa y mejor
    publicación) y **Mejores publicaciones**: las 5 con más interacción del periodo, con «Ver las N publicaciones».
  - **Publicaciones**: todas las de las redes, ordenables por cualquier columna, 15 y «Ver las N».
  - **Piezas**: las de Contenidos publicadas, con filtro de formato y «Anotar» (contactos, retención, resultado).
- Colores por resultado: en cada columna, de rojo (lo peor) a verde (lo mejor) según el puesto dentro del periodo y canal
  elegidos, con leyenda. Sin colores si hay menos de 3 valores distintos.
- Móvil: fichas en lugar de tablas, filtros que no se salen de la pantalla.
- `test/demo.mjs` acepta DEMO_REDES (volcado de cuentas y publicaciones) para ver Estadísticas con datos reales.
- Pruebas: 106 bien. Probado en Chromium (escritorio 1360 y móvil 390) con los datos reales del 28-nov.

## 28-nov-2026 (noche) · Piezas publicadas y calendario

- Revisión de piezas contra lo publicado en Zernio (YouTube e Instagram; LinkedIn aún no trae publicaciones).
  Pasan a «Publicado», con su fecha real, el enlace y las cifras (anotado en el historial de cada pieza):
  - Vídeo 1 (La franquicia sale antes que tú) → YouTube 20-nov (estaba «Grabado», 10-dic).
  - Vídeo 3 (Pacientes de ortodoncia sin descuentos) → YouTube 21-nov (estaba «Editado», 7-ene).
  - Vídeo 2 (¿Cuánto cuesta?) → YouTube 24-nov (estaba «Grabado», 17-dic).
  - Reel 3 (¿Te operarías con él?) → Instagram 26-nov (estaba «Guion», 11-ene).
  - «Si tu clínica cerrara mañana» → enlace y cifras del reel del 28-nov (ya estaba publicado).
  Para distinguir vídeo largo de Short se comprobó en YouTube: /shorts/ redirige en los largos.
- Sin pieza en Contenidos: 9 Shorts de YouTube (20-28 nov) y 2 reels de Instagram (22 y 25-nov). LinkedIn: las 8
  piezas pasadas ya estaban publicadas; las 4 programadas son de dic-ene.
- Calendario: lo publicado sale con ✓ en verde y su cifra (vistas o impresiones); lo que tiene fecha pasada sin estar
  publicado sale con «¿Salió?» en rojo discontinuo. Leyenda actualizada.
- Pruebas: 106 bien. Probado en Chromium (escritorio y móvil) con los datos reales.

## 29-nov-2026 · Calendario: red encima del título

- Cada publicación del calendario lleva encima una etiqueta con la red y el tipo: **YT** Vídeo YouTube (rojo),
  **IG** Reel (degradado de Instagram), **in** Post o Vídeo LinkedIn (azul) y **✉** Correo (morado).
  También en la bandeja «Sin fecha de publicación». Se deduce del formato y, si no, del canal.
- Probado en Chromium (1360 y 390).

## 29-nov-2026 · Calendario: estado real de lo que está por salir

- Antes todo lo futuro ponía «Sale» igual, estuviera listo o no. Ahora: **⏱ Programado** (relleno y marcado) si ya
  está listo, y el paso real (Guion, Grabado, Aprobada…) en naranja y más apagado si aún se está preparando.
- Leyenda actualizada. Los correos ya salen en el calendario con la etiqueta ✉ Correo en su fecha de envío.
- Probado en Chromium (1360 y 390).

## 29-nov-2026 · AVANIA Funnels: correos enviados de verdad

- Nueva tarjeta en Ajustes → «AVANIA Funnels · correos»: ID de la subcuenta de AVANIA y token de integración privada
  (pit-…, solo permiso de campañas de correo). El token se guarda cifrado en `settings`, nunca en el `.env`.
- Cada 6 horas (y con «Traer de Funnels») se leen las campañas de correo y se cruzan con las piezas de Correo
  (por «Correo N», asunto o nombre). Enviada → la pieza pasa a Publicado con el día real de envío (hora de Madrid);
  programada → Programado. Cada cambio queda en el historial de la pieza.
- La API no da la hora exacta de envío: para una campaña enviada se usa su última actualización.
- Tabla «Correos leídos» para enlazar a mano una campaña con su pieza o crear la pieza si no existe.
- Migración `sql/005_funnels.sql` (tabla `email_campaigns`), aplicada. Reiniciado `avania-marketing` (rutas nuevas).
- 17 pruebas nuevas con Funnels simulado (123 en total). Probado en Chromium (1360 y 390).

## 29-nov-2026 · Ajustes en pestañas

- Ajustes se reparte en pestañas arriba: General (correo de cada mañana y canales/series), Notion, Zernio y
  AVANIA Funnels. Cada una tiene su dirección (#/ajustes/notion…) y solo carga lo suyo.
- «Conectar Notion» (en Contenidos) lleva directo a su pestaña. El menú lateral sigue marcando Ajustes.
- Probado en Chromium (1360 y 390).

## 29-nov-2026 · Pruebas aisladas del correo real

- Con el SMTP ya configurado en el servidor, las pruebas lo leían del `.env` (vía dotenv) y 3 fallaban: pudieron mandar
  correos de prueba (resumen diario y «Enviarme una prueba») a super@avania.es. Ahora las pruebas vacían las variables
  SMTP_* y MAIL_FROM antes de arrancar: nunca envían nada. 123 bien.

## 29-nov-2026 · Contenidos: flujo nuevo, más sencillo

Pedido por Pascual: menos tablero y más flujo. Decidido con él: borrar solo las tareas (no las piezas), vídeos de
YouTube los jueves, estados Idea → Aprobada → Guion → Grabado → Editado → Programado → Publicado, y «Sale de» por dentro.
- **Flujo** (`src/flujo.js`): cada formato y estado tiene su tarea con fecha contando hacia atrás desde la publicación
  (escribir el post −7, grabar el microvídeo −4, editar el vídeo −5…). Se recalcula sola al cambiar estado o fecha
  (también si el cambio llega de Notion); una tarea escrita a mano se respeta hasta que la pieza se programa.
- **Días fijos**: posts de LinkedIn los martes, microvídeos los viernes, vídeos de YouTube los jueves.
- **Derivadas solas**: post aprobado → microvídeo (viernes) y correo del artículo (miércoles); vídeo aprobado → correo
  (mismo jueves); vídeo grabado → 5 shorts, uno al día. Si ya hay una pieza suelta ese día, se enlaza en vez de duplicar.
  Si la madre cambia de fecha, sus derivadas se mueven igual.
- **Pantallas**: pestañas Calendario (por defecto), Ideas (almacén con alta rápida y «Aprobar» con fecha), Tablero (sin
  la columna de ideas), Tareas y Correos. Tareas con un color por acción (aprobar, escribir, grabar, editar, programar,
  correo) y ⚠ si van atrasadas. Ficha simplificada: qué vamos a hacer, estado, formato, canal, fechas, tarea, copy,
  enlace a Notion y resultados (sin serie, sin «Sale de», sin Drive). Filtro de serie quitado.
- **Funnels**: casa «Youtube VIDEO N» con el correo que anuncia el vídeo N; los reenvíos (resend) no cuentan como
  envío ni cambian la fecha; correos enviados desde el 1-nov sin pieza se crean como Publicado.
- **Zernio**: lee lo programado (`GET /posts?status=scheduled`, solo cuentas de AVANIA; tabla `social_scheduled`,
  `sql/006`) y lo cruza con el calendario; lo publicado desde el 1-nov sin pieza se crea (shorts y reels, sin historias).
- **Aplicado una vez en producción** al reiniciar: 48 tareas borradas, 49 derivadas creadas, 86 piezas con tarea,
  1 correo de noviembre creado desde Funnels y 12 piezas desde YouTube/Instagram. A los 9 shorts importados se les
  quitó el vídeo de origen (no se puede saber con seguridad). Zernio no tiene nada programado (lo programado de LinkedIn
  no pasa por Zernio). Copia previa: `/root/backups/avania-marketing/pieces-2026-11-29-antes-del-flujo.sql`.
- 143 pruebas bien. Probado en Chromium (1360 y 390). Reiniciado `avania-marketing` dos veces.

## 29-nov-2026 · Vídeo 4 duplicado y Notion puesto al día desde aquí

- «Vídeo 4 — El dinero que tienes parado en presupuestos» (14-ene) archivado: es el mismo que «Grabar video 4
  Presupuestos» (8-dic), que se queda. El Correo 4 (ya escrito) pasa a ese vídeo y sale el 8-dic; los Reels 4A, 4B y 4C
  cuelgan ahora de él (fechas sin tocar). Archivado también el correo vacío que el flujo había creado para ese vídeo.
- Pascual: «lo de la base de datos es lo correcto, no lo de Notion». Se marcaron todas las piezas como pendientes y la
  sincronización subió las 123 enteras (fechas, estados, tareas, enlaces) a Notion: 0 fallos, 0 cambios traídos de vuelta.

## 29-nov-2026 · Calendario vacío por filtros guardados

- Pascual veía noviembre vacío (las 29 publicaciones estaban en la base y en Notion). Causa reproducida: el navegador
  guardaba el modo del calendario y los filtros; un filtro de canal o formato que no está en la lista dejaba el desplegable
  en «Todos» pero lo escondía todo.
- Ahora: el calendario siempre abre en «Todo» (el modo ya no se guarda), los filtros guardados que no existen se descartan
  al cargar, y bajo el mes sale «Este mes: N publicaciones y N tareas»; si algo queda escondido, aviso en ámbar con «Ver todo».
- Probado en Chromium con los datos reales. 143 pruebas bien. Sin reinicio (solo archivos de la página).

## 29-nov-2026 · Familias y pestaña «Cadenas»

- Cada post de LinkedIn y cada vídeo de YouTube es una «familia» con código y color propios (L7 = 7.º post por fecha,
  V4 = vídeo 4 por su título). Lo que sale de él (correo con el teaser, microvídeo, shorts, reels) lleva el mismo círculo
  con «↳ L7». Se ve en el calendario, en las tareas, en la ficha y en Correos.
- Calendario: al pasar el ratón por una pieza se resalta su familia y lo demás se apaga.
- Pestaña nueva **Cadenas** (también en el menú): por semanas, cada post/vídeo con flechas hacia sus derivadas
  (día, estado y tarea), y huecos «Falta…» si a un post o vídeo sin publicar le falta su correo, microvídeo o shorts.
- Ficha: «Este correo anuncia» / «Sale de» con enlace a la pieza madre.
- Probado en Chromium con los datos reales (1360 y 390). 143 pruebas bien. Sin reinicio.

## 2026-11-29 · Calendario: camino con flechas de cada familia

- Al pasar el ratón por una pieza del calendario, además de iluminarse su familia, se numeran sus pasos (1, 2, 3…)
  y se dibuja el camino con flechas curvas de un paso al siguiente, del color de la familia.
- Orden de los pasos: por fecha; el mismo día, primero la tarea y luego lo que sale. Las tareas de los shorts dicen de
  qué short son («Cortar el short del vídeo largo (short 3)»).
- Encima del calendario, una franja con el camino entero («L5 Camino: 1 Escribir el correo… → 2 Grabar el microvídeo →
  3 Sale el post → …»), con los pasos que caen en otro mes. Si es largo, tapa la leyenda y no mueve el calendario.
- Solo en escritorio (en el móvil el calendario es la agenda). Probado con datos reales en Chromium (1360 y 390).

## 30-nov-2026 · Lo publicado, atenuado
- Calendario y Cadenas: las piezas ya publicadas («Publicado» o «Revisado») se ven al 20 % de opacidad, como hechas. Subido al 40 % el mismo día a petición de Pascual.
  Al pasar el ratón (o al resaltar su familia) vuelven a verse enteras. Solo CSS (`marketing.css`).
- Probado en Chromium (1360 y 390).

## 30-nov-2026 · LinkedIn: post + microvídeo, sin correos, con flecha azul
- Revisado contra el planificador social de AVANIA Funnels (Zernio no da publicaciones de LinkedIn): los 8 de noviembre
  (4 posts + 4 microvídeos) cuadran en fecha y enlace con las piezas.
- La estrategia de LinkedIn ya no lleva correos: el flujo deja de crear el «Correo del artículo» al aprobar un post
  (`src/flujo.js`, prueba ajustada) y Cadenas ya no avisa de que falta. Archivadas las 21 piezas de correo que colgaban
  de posts (todas en «Aprobada», sin texto ni campaña; se pueden recuperar). En Notion van a la papelera en la próxima sincronización.
- Calendario: icono de LinkedIn de verdad en cada pieza de LinkedIn y flecha azul LinkedIn fija de cada post a su
  microvídeo (si los dos caen en el mes). Al resaltar una familia, las azules se apagan. En el móvil (agenda) no hay flechas.
- Probado en Chromium (1360 y 390). 143 pruebas bien.

## 2026-12-01 · Ficha: «Tarea realizada» y «Publicado»

- Arriba de cada ficha, la tarea que toca con su fecha («para el 6 dic, se puede adelantar») y el botón
  **✓ Tarea realizada**: pasa la pieza al estado siguiente y se pone sola la tarea que viene (por ejemplo, de «Cortar
  el short» a «Programar el short»). Sirve para adelantar trabajo antes de la fecha.
- Interruptor **Publicado**: activado, la pieza pasa a Publicado y se le quita la tarea; desactivado, vuelve al estado
  que tenía (o a Programado). Debajo, «↶ Deshacer» para volver atrás el último cambio hecho así.
- Si había cambios sin guardar en la ficha, se guardan junto con el cambio de estado.
- Revisión de publicadas: solo quedaba sin marcar el post de hoy (1-dic, programado); lo marcarán Zernio y Funnels.

## 2-dic-2026 · Flechas de LinkedIn solo con el ratón encima

- Pascual: «te has dejado algunas flechas activadas en algunos de los recorridos». Eran las flechas azules fijas de cada post de
  LinkedIn a su microvídeo (las del camino de familia ya se quitaban al salir). Ahora están ocultas y salen, en azul LinkedIn,
  solo al pasar el ratón por una pieza de ese recorrido, junto con su camino. `public/contenidos.js` (liOn en resaltarFamilia,
  data-fam en cada flecha) y `public/marketing.css`. Probado en la interfaz de prueba: 0 flechas quieto, 1 encima, 0 al salir.

## 2-dic-2026 · Contenidos, fase 1: calendario por canal y ficha por pasos

- Pascual: calendario súper sencillo con las tareas de cada día por canal y acción; lo principal, la ficha que se despliega, lo
  más esquemática posible; los shorts siguen (en YouTube).
- **Calendario**: solapas Todos · YouTube · Instagram · LinkedIn · Correo (con el recuento del mes). En cada día, una línea por
  cosa: icono del canal, la acción (Guion, Grabar, Editar, Programar, Resultados…) o «Sale» / «✓ Publicado», y el nombre de la
  pieza. Sin leyendas ni flechas. En el móvil, lista por días. Las piezas sin fecha, abajo y plegadas.
- **Ficha**: canal, formato, fecha y título; los pasos en fila (✓ hechos, el actual resaltado); debajo, solo lo que pide ese
  paso y «Avanzar → siguiente» / «← Atrás» / «Guardar». Pasos por formato (vídeo largo, reel y microvídeo: Aprobar, Guion,
  Grabar, Editar, Programar, Publicar, Resultados; short: Cortar…; post de LinkedIn: Escribir, Revisar y programar…; correo:
  Redactar, Programar en Funnels, Enviado…). Guion obligatorio para pasar a grabar; texto para posts y correos; resultado para
  cerrar. Al avanzar, la tarea pasa a la automática del paso. «Todos los datos de la pieza →» abre la ficha completa de antes
  (también para crear piezas).
- `sql/007_guion.sql` (pieces.script, solo aquí) aplicado; `src/pieces.js`, `src/index.js`; `src/flujo.js`: tarea «Medir los
  resultados» a los 7 días de publicar. Probado en la interfaz de prueba (escritorio y móvil); 143 pruebas bien.
- Siguientes: fase 2 (generar con Claude), fase 3 (correo a los 3 días con el enlace y envío a AVANIA Funnels), fase 4 (resultados).

## 3-dic-2026 — Avania Reply en el panel

- Nueva aplicación **Avania Reply** (reply.goavania.com) en Inicio (ficha) y en el menú (Aplicaciones), con icono de
  bocadillo con flecha de respuesta y una flechita ↗: al ser otra web, se abre en una pestaña nueva.
- `sql/008_reply.sql` (aplicada en producción): la tabla `apps` admite un enlace propio (`url`); si lo tiene, la ficha
  abre ese enlace. `/api/apps` devuelve `url`. Prueba nueva en `test/run.mjs` (144 bien).
- Probado en la demo con Chromium (1360 y 390): ficha y menú con el enlace, sin desbordes; nombre entero en el menú.
- Corrección: la ficha y el menú abrían la portada promocional en inglés del proyecto original y parecía que no iban
  a Avania Reply. Ahora llevan a `https://reply.goavania.com/dashboard` (panel; sin sesión, pantalla de acceso).
  `sql/009_reply_panel.sql` aplicada en producción. 144 pruebas bien.
