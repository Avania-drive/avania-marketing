// Correo de cada mañana con las tareas de Contenidos: atrasadas, las de hoy, lo que sale hoy y los 2 días siguientes
// (por si se pueden adelantar). Ajustes en la tabla settings (clave «resumen»); se cambian en Ajustes.
import { q } from './db.js';
import { agenda, todayMadrid, TZ } from './agenda.js';
import { sendMail, mailEnabled, layout, esc, PUBLIC_URL } from './mailer.js';

const KEY = 'resumen';
const DEFAULTS = { activo: true, hora: '08:00', destinatarios: [], fines_de_semana: true };

export async function resumenConfig() {
  const v = (await q('select value from settings where key = $1', [KEY])).rows[0]?.value || {};
  const cfg = { ...DEFAULTS, ...v };
  // Sin destinatarios elegidos, va a los superadministradores activos.
  const efectivos = cfg.destinatarios.length ? cfg.destinatarios
    : (await q("select email from team_users where role = 'super_admin' and active order by created_at")).rows.map((r) => r.email);
  return { ...cfg, efectivos, correo_configurado: mailEnabled() };
}
export async function saveResumenConfig(body) {
  const patch = {};
  if ('activo' in body) patch.activo = Boolean(body.activo);
  if ('fines_de_semana' in body) patch.fines_de_semana = Boolean(body.fines_de_semana);
  if ('hora' in body) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.hora || '')) throw Object.assign(new Error('Hora no válida'), { status: 400 }); patch.hora = body.hora; }
  if ('destinatarios' in body) {
    const list = (Array.isArray(body.destinatarios) ? body.destinatarios : String(body.destinatarios || '').split(/[,;\s]+/)).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
    const bad = list.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (bad) throw Object.assign(new Error(`Correo no válido: ${bad}`), { status: 400 });
    if (list.length > 10) throw Object.assign(new Error('Como mucho 10 destinatarios'), { status: 400 });
    patch.destinatarios = [...new Set(list)];
  }
  await q(`insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`, [KEY, JSON.stringify(patch)]);
}

const DIAS = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dia = (iso) => DIAS.format(new Date(`${iso}T12:00:00Z`));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const corto = (iso) => new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

// Arma el correo. Devuelve null si no hay nada que contar (no se manda un correo vacío).
export function buildResumen(a) {
  const n = a.atrasadas.length + a.hoy.length;
  if (!n && !a.proximas.length && !a.salen.length) return null;
  const link = `${PUBLIC_URL}/#/contenidos/tareas`;
  const row = (p, when, color) => `<tr><td style="padding:8px 10px 8px 0;vertical-align:top;white-space:nowrap;font-weight:600;color:${color}">${esc(when)}</td>
    <td style="padding:8px 0;border-bottom:1px solid #f0f0f0"><div style="font-weight:600">${esc(p.my_task)}</div><div style="font-size:13px;color:#6b7280">${esc(p.format || '')}${p.format ? ' · ' : ''}${esc(p.title)} · ${esc(p.status)}</div></td></tr>`;
  const pub = (p) => `<tr><td style="padding:6px 10px 6px 0;white-space:nowrap;font-weight:600;color:#0f766e">${esc(p.publish_on === a.today ? 'Hoy' : corto(p.publish_on))}</td>
    <td style="padding:6px 0;border-bottom:1px solid #f0f0f0">${esc(p.title)} <span style="font-size:13px;color:#6b7280">· ${esc(p.format || '')} · ${esc(p.channel || '')} · ${esc(p.status)}</span></td></tr>`;
  const block = (title, sub, rows) => rows.length ? `<h2 style="font-size:16px;margin:20px 0 4px">${title}</h2>${sub ? `<p style="margin:0 0 6px;font-size:13px;color:#6b7280">${sub}</p>` : ''}<table style="width:100%;border-collapse:collapse;font-size:14px">${rows.join('')}</table>` : '';
  const inner = `<h1 style="font-size:20px;margin:0 0 4px">Tus tareas de Contenidos</h1>
    <p style="margin:0;color:#6b7280">${esc(cap(dia(a.today)))}</p>
    ${!n ? '<p style="margin:16px 0 0">Hoy no tienes ninguna tarea con fecha. 🎉</p>' : ''}
    ${block(`Atrasadas (${a.atrasadas.length})`, 'Tenían que estar hechas antes de hoy.', a.atrasadas.map((p) => row(p, corto(p.task_on), '#b42318')))}
    ${block(`Hoy (${a.hoy.length})`, '', a.hoy.map((p) => row(p, 'Hoy', '#b54708')))}
    ${block('Se publica', 'Hoy y los dos próximos días. Comprueba que está todo listo.', a.salen.map(pub))}
    ${block(`Próximos 2 días (${a.proximas.length})`, 'Por si las puedes adelantar.', a.proximas.map((p) => row(p, corto(p.task_on), '#0f766e')))}
    <p style="margin:22px 0 0"><a href="${link}" style="background:#0f766e;color:#fff;text-decoration:none;padding:11px 18px;border-radius:9px;font-weight:700;display:inline-block">Abrir mis tareas</a></p>`;
  const text = [`Tus tareas de Contenidos · ${dia(a.today)}`, '',
    ...(a.atrasadas.length ? ['ATRASADAS', ...a.atrasadas.map((p) => `- ${corto(p.task_on)}: ${p.my_task} (${p.title})`), ''] : []),
    ...(a.hoy.length ? ['HOY', ...a.hoy.map((p) => `- ${p.my_task} (${p.title})`), ''] : []),
    ...(a.salen.length ? ['SE PUBLICA', ...a.salen.map((p) => `- ${corto(p.publish_on)}: ${p.title} (${p.status})`), ''] : []),
    ...(a.proximas.length ? ['PRÓXIMOS 2 DÍAS (por si las puedes adelantar)', ...a.proximas.map((p) => `- ${corto(p.task_on)}: ${p.my_task} (${p.title})`), ''] : []),
    link].join('\n');
  const subject = n ? `Contenidos · hoy ${a.hoy.length} tarea${a.hoy.length === 1 ? '' : 's'}${a.atrasadas.length ? ` y ${a.atrasadas.length} atrasada${a.atrasadas.length === 1 ? '' : 's'}` : ''}`
    : `Contenidos · hoy sin tareas · ${a.proximas.length} en los próximos 2 días`;
  return { subject, html: layout(inner), text };
}

// Envía el resumen de hoy a los destinatarios (o a `to` si es una prueba). Devuelve { enviado, motivo }.
export async function sendResumen({ to, force = false } = {}) {
  const cfg = await resumenConfig();
  const dest = to ? [to] : cfg.efectivos;
  if (!dest.length) return { enviado: false, motivo: 'No hay destinatarios' };
  const mail = buildResumen(await agenda());
  if (!mail) return { enviado: false, motivo: 'No hay nada que contar hoy ni en los próximos 2 días' };
  if (!force && !to && !cfg.activo) return { enviado: false, motivo: 'Desactivado' };
  await sendMail({ to: dest.join(', '), ...mail });
  return { enviado: true, a: dest };
}

// Se llama cada minuto: si ya es la hora y hoy no se ha mandado, lo manda una vez.
export async function tickResumen(now = new Date()) {
  const cfg = await resumenConfig();
  if (!cfg.activo || !cfg.correo_configurado) return;
  const today = todayMadrid(now);
  if (cfg.ultimo_envio === today) return;
  if (cfg.reintentar_desde && now < new Date(cfg.reintentar_desde)) return;
  const hm = now.toLocaleTimeString('es-ES', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  if (hm < cfg.hora) return;
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  const mark = (extra = {}) => q(`update settings set value = value || $2::jsonb where key = $1`, [KEY, JSON.stringify({ ultimo_envio: today, ...extra })]);
  await q(`insert into settings (key, value) values ($1, '{}'::jsonb) on conflict (key) do nothing`, [KEY]);
  if (!cfg.fines_de_semana && (wd === 0 || wd === 6)) { await mark({ ultimo_resultado: 'Fin de semana: no se envía' }); return; }
  try {
    const r = await sendResumen();
    await mark({ ultimo_resultado: r.enviado ? `Enviado a ${r.a.length} destinatario${r.a.length > 1 ? 's' : ''}` : r.motivo });
  } catch (e) {
    // No se da el día por hecho: se reintenta dentro de 30 minutos.
    await q(`update settings set value = value || $2::jsonb where key = $1`, [KEY, JSON.stringify({ ultimo_resultado: `Falló (se reintenta en 30 min): ${e.message}`, reintentar_desde: new Date(now.getTime() + 30 * 60e3).toISOString() })]);
    console.error('resumen diario:', e.message);
  }
}
