// Flujo de trabajo de Contenidos (29-nov-2026, a petición de Pascual):
// - LinkedIn: idea (almacén) → aprobada → se escribe el post (sale los MARTES) → de él sale un microvídeo (VIERNES)
//   Sin correo: la estrategia de LinkedIn no lleva correos (30-nov, a petición de Pascual).
// - YouTube: guion → aprobar → grabar → editar → publicar (JUEVES). Del vídeo grabado salen 5 shorts, uno al día
//   después del vídeo, y un correo con un teaser sin spoiler (el mismo jueves).
// - Cada estado lleva su tarea (texto + fecha antes de publicar). La tarea se recalcula sola al cambiar de estado
//   o de fecha, salvo que alguien la haya escrito a mano.
// - «Sale de» (parent_id) ya no se ve en la ficha, pero se guarda: así se crean solas las piezas derivadas.
import { q } from './db.js';

export const DIA = { 'Post LinkedIn': 2, 'Vídeo LinkedIn': 5, 'Vídeo largo': 4 };   // día de la semana (1 = lunes)
const PUBLICADAS = ['Publicado', 'Revisado'];
const ORDEN = ['Idea', 'Aprobada', 'Guion', 'Grabado', 'Editado', 'Programado', 'Publicado', 'Revisado'];
const idx = (s) => ORDEN.indexOf(s);

// [texto de la tarea, días respecto a la fecha de publicación]
const T = (texto, dias) => ({ texto, dias });
const VIDEO_CORTO = (que) => ({
  Aprobada: T(`Escribir el guion del ${que}`, -6), Guion: T(`Grabar el ${que}`, -4),
  Grabado: T(`Editar el ${que}`, -2), Editado: T(`Programar el ${que}`, -1),
});
const REGLAS = {
  'Post LinkedIn': { Aprobada: T('Escribir el post', -7), Guion: T('Revisar y programar el post', -2), Grabado: T('Revisar y programar el post', -2), Editado: T('Revisar y programar el post', -2) },
  'Vídeo LinkedIn': VIDEO_CORTO('microvídeo'),
  Reel: VIDEO_CORTO('reel'),
  'Vídeo largo': { Aprobada: T('Escribir el guion del vídeo', -14), Guion: T('Aprobar el guion y grabar el vídeo', -9), Grabado: T('Editar el vídeo largo', -5), Editado: T('Subir y programar el vídeo en YouTube', -2) },
  Short: { Aprobada: T('Cortar el short del vídeo largo', -3), Guion: T('Cortar el short del vídeo largo', -3), Grabado: T('Cortar el short del vídeo largo', -3), Editado: T('Programar el short', -1) },
  Correo: { Aprobada: T('Escribir el correo (teaser, sin spoiler)', -4), Guion: T('Dejar el correo programado en AVANIA Funnels', -1), Grabado: T('Dejar el correo programado en AVANIA Funnels', -1), Editado: T('Dejar el correo programado en AVANIA Funnels', -1) },
};
const GENERAL = { Aprobada: T('Escribir el texto', -7), Guion: T('Revisar y programar', -2), Grabado: T('Editar', -3), Editado: T('Programar', -1) };
// Una semana después de publicar: medir los primeros resultados (2-dic-2026). Al rellenarlos la pieza pasa a «Revisado».
for (const r of [...Object.values(REGLAS), GENERAL]) r.Publicado = T('Medir los resultados', 7);

export const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// El día de la semana pedido (1 = lunes … 7 = domingo) dentro de la misma semana (de lunes a domingo).
export const enSemana = (iso, dia) => { const d = new Date(`${iso}T12:00:00Z`); return addDays(iso, dia - (((d.getUTCDay() + 6) % 7) + 1)); };
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const fecha = (v) => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);

// Tarea que toca a una pieza según su formato, estado y fecha. Ideas, programadas y publicadas: ninguna.
export function tareaDe(p) {
  const r = (REGLAS[p.format] || GENERAL)[p.status];
  if (!r) return { my_task: null, task_on: null };
  const pub = fecha(p.publish_on);
  return { my_task: r.texto, task_on: pub ? addDays(pub, r.dias) : null };
}
// ¿La tarea que tiene es la automática (o ninguna)? Si alguien la escribió a mano, no se toca.
export const tareaAutomatica = (p) => !p.my_task || Object.values(REGLAS).concat(GENERAL).some((r) => Object.values(r).some((t) => t.texto === p.my_task));

async function nueva(datos, por) {
  const cols = Object.keys(datos);
  const id = (await q(`insert into pieces (${cols.join(', ')}, notion_pending) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}, true) returning id`, cols.map((c) => datos[c]))).rows[0].id;
  await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [id, por]);
  return id;
}
const enlazar = async (hija, madre, por) => {
  await q('update pieces set parent_id = $2, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1', [hija, madre]);
  await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [hija, por]);
};

// Piezas que salen de esta (si aún no existen): las enlaza si ya hay una suelta ese día, o las crea.
// Devuelve los ids creados.
export async function derivadas(id) {
  const p = (await q('select id, title, format, channel, status, publish_on::text as publish_on from pieces where id = $1 and not archived', [id])).rows[0];
  if (!p || !p.publish_on || p.publish_on < hoy() || idx(p.status) < idx('Aprobada')) return [];
  const hijas = (await q('select id, format from pieces where parent_id = $1 and not archived', [p.id])).rows;
  const quiero = [];
  if (p.format === 'Post LinkedIn') {
    quiero.push({ format: 'Vídeo LinkedIn', channel: p.channel, publish_on: addDays(p.publish_on, 3), title: `Microvídeo — ${p.title}` });
  }
  if (p.format === 'Vídeo largo') {
    quiero.push({ format: 'Correo', channel: 'Email', publish_on: p.publish_on, title: `Correo del vídeo — ${p.title}` });
    if (idx(p.status) >= idx('Grabado')) for (let n = 1; n <= 5; n++) quiero.push({ format: 'Short', channel: p.channel, publish_on: addDays(p.publish_on, n), title: `Short ${n} — ${p.title}`, n });
  }
  const creadas = [];
  for (const w of quiero) {
    const ya = hijas.filter((h) => h.format === w.format);
    if (w.format === 'Short' ? ya.length >= w.n : ya.length) continue;
    // ¿Hay ya una pieza suelta de ese formato ese día (y del mismo canal)? Se enlaza en vez de duplicar.
    const suelta = (await q(`select id from pieces where not archived and parent_id is null and id <> $1 and format = $2 and publish_on = $3
                             and (channel is not distinct from $4 or $2 = 'Correo') limit 1`, [p.id, w.format, w.publish_on, w.channel])).rows[0];
    if (suelta) { await enlazar(suelta.id, p.id, `Enlazada a «${p.title}» (sale de esa pieza).`); hijas.push({ id: suelta.id, format: w.format }); continue; }
    const nuevaId = await nueva({ title: w.title, format: w.format, channel: w.channel, status: 'Aprobada', publish_on: w.publish_on, parent_id: p.id,
      ...tareaDe({ format: w.format, status: 'Aprobada', publish_on: w.publish_on }) }, `Creada sola: sale de «${p.title}».`);
    hijas.push({ id: nuevaId, format: w.format });
    creadas.push(nuevaId);
  }
  return creadas;
}

// Tras crear o cambiar una pieza: su tarea al día (si es automática) y sus derivadas. Devuelve las piezas creadas.
export async function aplicarFlujo(id, { forzarTarea = false } = {}) {
  const p = (await q('select id, format, status, publish_on::text as publish_on, my_task, task_on::text as task_on from pieces where id = $1 and not archived', [id])).rows[0];
  if (!p) return [];
  // Programada o publicada: ya no queda nada que hacer, ni siquiera una tarea escrita a mano.
  if (forzarTarea || tareaAutomatica(p) || ['Programado', 'Publicado', 'Revisado'].includes(p.status)) {
    const t = tareaDe(p);
    if (t.my_task !== p.my_task || t.task_on !== p.task_on) {
      await q('update pieces set my_task = $2, task_on = $3, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1', [id, t.my_task, t.task_on]);
    }
  }
  return derivadas(id);
}

// Si cambia la fecha de una pieza, sus derivadas aún no programadas se mueven lo mismo.
export async function moverDerivadas(id, antes, ahora) {
  if (!antes || !ahora || antes === ahora) return;
  const dias = Math.round((Date.parse(`${ahora}T12:00:00Z`) - Date.parse(`${antes}T12:00:00Z`)) / 864e5);
  const r = await q(`update pieces set publish_on = publish_on + $2::int, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending
                     where parent_id = $1 and not archived and publish_on is not null and status not in ('Programado','Publicado','Revisado') returning id`, [id, dias]);
  for (const { id: h } of r.rows) await aplicarFlujo(h);
}

// Replanificación completa (una vez, el 29-nov): borra las tareas, coloca cada formato en su día, crea las derivadas
// y pone a cada pieza la tarea que le toca. `antesDeTareas` permite traer antes lo de Funnels y Zernio.
export async function replanificar({ antesDeTareas } = {}) {
  const res = { tareas_borradas: 0, movidas: 0, derivadas: 0, con_tarea: 0 };
  res.tareas_borradas = (await q(`update pieces set my_task = null, task_on = null, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending
                                  where not archived and (my_task is not null or task_on is not null) returning id`)).rowCount;
  // Cada formato a su día (solo lo futuro que aún no está programado ni publicado).
  const futuras = (await q(`select id, title, format, publish_on::text as publish_on from pieces where not archived and publish_on >= $1
                            and status not in ('Programado','Publicado','Revisado') and format = any($2::text[])`, [hoy(), Object.keys(DIA)])).rows;
  for (const p of futuras) {
    const nuevo = enSemana(p.publish_on, DIA[p.format]);
    if (nuevo === p.publish_on || nuevo < hoy()) continue;
    await q('update pieces set publish_on = $2, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1', [p.id, nuevo]);
    await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [p.id, `Nuevo calendario: pasa del ${p.publish_on} al ${nuevo} (${p.format === 'Post LinkedIn' ? 'los posts salen los martes' : p.format === 'Vídeo largo' ? 'los vídeos de YouTube salen los jueves' : 'los microvídeos salen los viernes'}).`]);
    res.movidas++;
  }
  if (antesDeTareas) res.fuentes = await antesDeTareas();
  // Primero los vídeos y los posts (crean sus derivadas), luego las tareas de todo.
  for (const { id } of (await q("select id from pieces where not archived and format in ('Vídeo largo','Post LinkedIn') order by publish_on")).rows) res.derivadas += (await derivadas(id)).length;
  for (const { id } of (await q('select id from pieces where not archived')).rows) await aplicarFlujo(id, { forzarTarea: true });
  res.con_tarea = (await q('select count(*)::int as n from pieces where not archived and my_task is not null')).rows[0].n;
  return res;
}
