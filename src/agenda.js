// Agenda de Contenidos: tareas atrasadas, de hoy y de los próximos días, y lo que se publica. La usan los avisos
// del panel y el correo de cada mañana. Una tarea está pendiente si la pieza tiene «Mi tarea» con fecha y sigue en
// Idea, Aprobada o Guion (igual que «Mis tareas»: al marcarla como hecha, la pieza avanza y la tarea sale).
import { q } from './db.js';

export const TZ = 'Europe/Madrid';
export const PENDING_STATES = ['Idea', 'Aprobada', 'Guion', 'Grabado', 'Editado'];   // con tarea pendiente: todo lo que aún no está programado ni publicado
export const AHEAD_DAYS = 2;

// Fecha de hoy en Madrid (AAAA-MM-DD), sin depender de la zona del servidor.
export const todayMadrid = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: TZ });
export const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export async function agenda(today = todayMadrid(), ahead = AHEAD_DAYS) {
  const until = addDays(today, ahead);
  const cols = 'id, title, status, format, channel, publish_on, my_task, task_on';
  const [tasks, pubs] = await Promise.all([
    q(`select ${cols} from pieces where not archived and my_task is not null and task_on is not null and task_on <= $1 and status = any($2::text[])
       order by task_on, title`, [until, PENDING_STATES]),
    q(`select ${cols} from pieces where not archived and publish_on between $1 and $2 and status not in ('Publicado', 'Revisado')
       order by publish_on, title`, [today, until]),
  ]);
  const t = tasks.rows;
  return {
    today, until,
    atrasadas: t.filter((x) => x.task_on < today),
    hoy: t.filter((x) => x.task_on === today),
    proximas: t.filter((x) => x.task_on > today),
    salen: pubs.rows,
  };
}
