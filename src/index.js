// Avania Marketing (marketing.goavania.com): panel con las aplicaciones de marketing. La primera, Contenidos.
import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q } from './db.js';
import { hashPassword, verifyPassword, randomToken, sha256 } from './crypto.js';
import { COOKIE, parseCookies, createSession, clearCookie, loadSession, requireUser, requireReady, requireRole, publicUser, tooMany } from './auth.js';
import { ESTADOS, FORMATOS, RESULTADOS, FIELDS, METRICS, EXTRA_METRICS, cleanPiece, isUuid } from './pieces.js';
import { notionConfig, publicConfig, saveNotionConfig, testNotion, pushPiece, syncNotion } from './notion.js';
import { optionsOf, KINDS } from './options.js';
import { aplicarFlujo, moverDerivadas, replanificar } from './flujo.js';
import { funnelsConfig, publicFunnels, saveFunnelsConfig, testFunnels, syncFunnels, listaCampañas, enlazarCampaña } from './funnels.js';
import { zernioConfig, publicZernio, saveZernioConfig, testZernio, syncZernio, resumenRedes, listaCuentas, cambiarCuenta } from './zernio.js';
import { agenda } from './agenda.js';
import { resumenConfig, saveResumenConfig, sendResumen, buildResumen, tickResumen } from './resumen.js';

export const app = express();
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ip = (req) => req.ip || 'x';
const fail = (status, error) => Object.assign(new Error(error), { status });

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '300kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  // Las escrituras solo se aceptan como JSON (junto con SameSite=Strict, frena el CSRF).
  if (req.method !== 'GET' && req.path.startsWith('/api/') && !req.is('application/json') && Number(req.headers['content-length'] || 0) > 0) return res.status(415).json({ error: 'Solo JSON' });
  next();
});
app.use(loadSession);

const staff = [requireUser, requireReady];
const admins = [...staff, requireRole('super_admin', 'admin')];

// ───────── Salud ─────────
app.get('/api/health', wrap(async (_req, res) => { await q('select 1'); res.json({ ok: true }); }));

// ───────── Sesión y cuenta ─────────
app.post('/api/login', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (tooMany(`login:${ip(req)}:${email}`)) return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
  const u = (await q('select * from team_users where email = $1 and active', [email])).rows[0];
  // Se verifica siempre algo para no delatar por el tiempo de respuesta si el correo existe.
  const ok = u ? verifyPassword(String(req.body.password || ''), u.password_hash) : (verifyPassword('x', 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA'), false);
  if (!ok) return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
  await createSession(req, res, u.id);
  res.json({ user: publicUser(u) });
}));
app.post('/api/logout', wrap(async (req, res) => {
  const t = parseCookies(req)[COOKIE];
  if (t) await q('delete from sessions where token_hash = $1', [sha256(t)]);
  clearCookie(res);
  res.json({ ok: true });
}));
app.get('/api/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));
app.post('/api/password', requireUser, wrap(async (req, res) => {
  const { current, next } = req.body;
  if (!verifyPassword(String(current || ''), req.user.password_hash)) throw fail(400, 'La contraseña actual no es correcta');
  if (String(next || '').length < 12) throw fail(400, 'La nueva contraseña debe tener al menos 12 caracteres');
  await q('update team_users set password_hash = $1, must_change_password = false where id = $2', [hashPassword(next), req.user.id]);
  await q('delete from sessions where user_id = $1 and id <> $2', [req.user.id, req.session.id]);
  res.json({ ok: true });
}));
app.put('/api/me/prefs', ...staff, wrap(async (req, res) => {
  const p = { ...(req.user.prefs || {}) };
  if ('theme' in req.body) p.theme = ['light', 'dark'].includes(req.body.theme) ? req.body.theme : undefined;
  if ('accent' in req.body) p.accent = /^#[0-9a-f]{6}$/i.test(req.body.accent || '') ? req.body.accent : undefined;
  if (typeof req.body.name === 'string' && req.body.name.trim()) await q('update team_users set name = $1 where id = $2', [req.body.name.trim().slice(0, 120), req.user.id]);
  const clean = JSON.parse(JSON.stringify(p));
  await q('update team_users set prefs = $1 where id = $2', [clean, req.user.id]);
  res.json({ prefs: clean });
}));

// ───────── Aplicaciones del panel ─────────
app.get('/api/apps', ...staff, wrap(async (_req, res) => {
  res.json({ apps: (await q('select slug, name, description, url from apps where active order by position, name')).rows });
}));

// ───────── Contenidos ─────────
const PIECE_COLS = `p.id, p.notion_id, p.title, p.status, p.format, p.channel, p.series, p.publish_on, p.my_task, p.task_on, p.published_url, p.drive_url,
  p.copy, p.result, p.views, p.interactions, p.contacts, p.retention, p.result_notes, p.parent_id, p.notion_pending, p.updated_at,
  p.impressions, p.reactions, p.comments, p.shares, p.clicks, p.watch_minutes, p.stats_at, p.stats_source, p.created_at, p.script`;   // script: guion (sql/007)
const getPiece = async (id) => (await q(`select ${PIECE_COLS} from pieces p where p.id = $1 and not p.archived`, [id])).rows[0];
const log = (pieceId, userId, what) => q('insert into piece_log (piece_id, user_id, what) values ($1,$2,$3)', [pieceId, userId, what]);
const LABEL = { title: 'título', status: 'estado', format: 'formato', channel: 'canal', series: 'serie', publish_on: 'fecha de publicación', my_task: 'tarea', task_on: 'fecha de la tarea', published_url: 'enlace publicado', drive_url: 'archivo', copy: 'copy', result: 'resultado', views: 'vistas', interactions: 'interacciones', contacts: 'contactos', retention: 'retención', result_notes: 'notas de resultado', parent_id: 'pieza madre', impressions: 'impresiones', reactions: 'reacciones', comments: 'comentarios', shares: 'compartidos', clicks: 'clics', watch_minutes: 'minutos vistos' };

app.get('/api/contenidos/meta', ...staff, wrap(async (_req, res) => {
  const { canales, series } = await optionsOf();
  res.json({ estados: ESTADOS.filter((e) => e !== 'Revisado'), formatos: FORMATOS, canales, series, resultados: RESULTADOS, notion: publicConfig(await notionConfig()) });
}));

// Avisos: tareas atrasadas, de hoy y de los 2 próximos días, y lo que se publica (para el panel y el menú).
app.get('/api/contenidos/avisos', ...staff, wrap(async (_req, res) => res.json(await agenda())));

// ───────── Canales y series (listas editables) ─────────
// Ver: todo el equipo (con cuántas piezas usan cada uno). Añadir: todo el equipo (desde la ficha). Renombrar y borrar: administración.
app.get('/api/contenidos/opciones', ...staff, wrap(async (_req, res) => {
  const r = await q(`select o.id, o.kind, o.name, (select count(*) from pieces p where not p.archived and (case o.kind when 'canal' then p.channel else p.series end) = o.name)::int uses
                     from options o order by o.kind, o.position, lower(o.name)`);
  res.json({ opciones: r.rows });
}));
app.post('/api/contenidos/opciones', ...staff, wrap(async (req, res) => {
  const kind = KINDS[req.body.kind] ? req.body.kind : null;
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!kind) throw fail(400, 'Tipo no válido');
  if (!name) throw fail(400, `Escribe el nombre ${kind === 'canal' ? 'del canal' : 'de la serie'}`);
  if (/,/.test(name)) throw fail(400, 'Sin comas, por favor (Notion no las admite en las opciones)');
  const dup = (await q('select name from options where kind = $1 and lower(name) = lower($2)', [kind, name])).rows[0];
  if (dup) throw fail(409, `Ya existe ${kind === 'canal' ? 'el canal' : 'la serie'} «${dup.name}»`);
  const r = await q('insert into options (kind, name, position) values ($1, $2, (select coalesce(max(position), 0) + 1 from options where kind = $1)) returning id, kind, name', [kind, name]);
  res.status(201).json({ opcion: r.rows[0] });
}));
app.patch('/api/contenidos/opciones/:id', ...admins, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrado');
  const o = (await q('select * from options where id = $1', [req.params.id])).rows[0];
  if (!o) throw fail(404, 'No encontrado');
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 100);
  if (!name) throw fail(400, 'Escribe el nombre');
  if (/,/.test(name)) throw fail(400, 'Sin comas, por favor (Notion no las admite en las opciones)');
  if ((await q('select 1 from options where kind = $1 and lower(name) = lower($2) and id <> $3', [o.kind, name, o.id])).rowCount) throw fail(409, 'Ya existe otro con ese nombre');
  const col = KINDS[o.kind];
  await q('update options set name = $1 where id = $2', [name, o.id]);
  // Las piezas que lo usaban pasan al nombre nuevo (y se suben a Notion en la siguiente sincronización).
  const moved = await q(`update pieces set ${col} = $1, updated_at = now(), notion_pending = notion_id is not null or notion_pending where ${col} = $2 returning id`, [name, o.name]);
  for (const { id } of moved.rows) await log(id, req.user.id, `${o.kind === 'canal' ? 'Canal' : 'Serie'} renombrado: ${o.name} → ${name}`);
  res.json({ ok: true, piezas: moved.rowCount });
}));
app.delete('/api/contenidos/opciones/:id', ...admins, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrado');
  const o = (await q('select * from options where id = $1', [req.params.id])).rows[0];
  if (!o) throw fail(404, 'No encontrado');
  const used = (await q(`select count(*)::int n from pieces where not archived and ${KINDS[o.kind]} = $1`, [o.name])).rows[0].n;
  if (used) throw fail(409, `No se puede borrar: lo usan ${used} pieza${used > 1 ? 's' : ''}. Cámbialas antes o cambia el nombre.`);
  await q('delete from options where id = $1', [o.id]);
  res.json({ ok: true });
}));
app.get('/api/contenidos/piezas', ...staff, wrap(async (_req, res) => {
  res.json({ piezas: (await q(`select ${PIECE_COLS} from pieces p where not p.archived order by p.publish_on nulls last, p.title`)).rows });
}));
app.post('/api/contenidos/piezas', ...staff, wrap(async (req, res) => {
  const v = cleanPiece(req.body, { partial: false, ...(await optionsOf()) });
  if (v.parent_id && !(await getPiece(v.parent_id))) throw fail(400, 'La pieza madre no existe');
  const cols = FIELDS;
  // Queda «pendiente de subir» hasta que Notion la acepte (si Notion no está conectado, se sube al conectarlo).
  const r = await q(`insert into pieces (${cols.join(', ')}, notion_pending) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}, true) returning id`, cols.map((c) => v[c] ?? null));
  const id = r.rows[0].id;
  await log(id, req.user.id, 'Creó la pieza');
  const creadas = await aplicarFlujo(id);
  const notion = await pushPiece(id);
  for (const h of creadas) await pushPiece(h);
  res.status(201).json({ pieza: await getPiece(id), notion });
}));
app.patch('/api/contenidos/piezas/:id', ...staff, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrada');
  const cur = await getPiece(req.params.id);
  if (!cur) throw fail(404, 'No encontrada');
  const v = cleanPiece(req.body, await optionsOf());
  if (v.parent_id === cur.id) throw fail(400, 'Una pieza no puede salir de sí misma');
  if (v.parent_id && !(await getPiece(v.parent_id))) throw fail(400, 'La pieza madre no existe');
  const keys = Object.keys(v).filter((k) => String(v[k] ?? '') !== String(cur[k] ?? ''));
  if (!keys.length) return res.json({ pieza: cur, notion: { skipped: true } });
  const stats = keys.some((k) => METRICS.includes(k)) ? ", stats_at = now(), stats_source = 'manual'" : '';
  const toNotion = keys.some((k) => !EXTRA_METRICS.includes(k));   // las métricas solo de aquí no se suben a Notion
  await q(`update pieces set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now()${stats}${toNotion ? ', notion_pending = notion_id is not null or notion_pending' : ''} where id = $1`, [cur.id, ...keys.map((k) => v[k])]);
  await log(cur.id, req.user.id, keys.includes('status') ? `Estado: ${cur.status} → ${v.status}` : `Cambió ${keys.map((k) => LABEL[k]).join(', ')}`);
  // Flujo: tarea del nuevo paso, derivadas (microvídeo, shorts, correo) y, si cambia la fecha, las derivadas se mueven.
  let creadas = [];
  if (keys.some((k) => ['status', 'publish_on', 'format'].includes(k))) {
    if (keys.includes('publish_on')) await moverDerivadas(cur.id, cur.publish_on && String(cur.publish_on).slice(0, 10), v.publish_on);
    creadas = await aplicarFlujo(cur.id);
  }
  const notion = creadas.length || keys.some((k) => ['status', 'publish_on', 'format'].includes(k)) ? await pushPiece(cur.id) : toNotion ? await pushPiece(cur.id, keys) : { skipped: true };
  for (const h of creadas) await pushPiece(h);
  res.json({ pieza: await getPiece(cur.id), notion, creadas: creadas.length });
}));
app.delete('/api/contenidos/piezas/:id', ...staff, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrada');
  const r = await q('update pieces set archived = true, updated_at = now(), notion_pending = notion_id is not null where id = $1 and not archived returning id', [req.params.id]);
  if (!r.rowCount) throw fail(404, 'No encontrada');
  await q('update pieces set parent_id = null where parent_id = $1', [req.params.id]);
  await log(req.params.id, req.user.id, 'Archivó la pieza');
  res.json({ ok: true, notion: await pushPiece(req.params.id) });
}));
app.get('/api/contenidos/piezas/:id/historial', ...staff, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrada');
  res.json({ historial: (await q(`select l.what, l.at, coalesce(nullif(u.name, ''), u.email, 'Notion') who from piece_log l left join team_users u on u.id = l.user_id
                                   where l.piece_id = $1 order by l.at desc limit 50`, [req.params.id])).rows });
}));
app.post('/api/contenidos/notion/sincronizar', ...staff, wrap(async (_req, res) => {
  res.json({ resultado: await syncNotion(), notion: publicConfig(await notionConfig()) });
}));

// ───────── Estadísticas: seguidores por canal (las métricas de cada pieza van en la propia pieza) ─────────
app.get('/api/estadisticas/seguidores', ...staff, wrap(async (_req, res) => {
  res.json({ seguidores: (await q("select channel, on_date, followers, source from channel_stats where on_date > current_date - 400 order by channel, on_date")).rows });
}));
app.post('/api/estadisticas/seguidores', ...staff, wrap(async (req, res) => {
  const { canales } = await optionsOf();
  const channel = canales.find((c) => c.toLowerCase() === String(req.body.channel || '').trim().toLowerCase());
  if (!channel) throw fail(400, 'Canal no válido');
  const on = String(req.body.on_date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) throw fail(400, 'Fecha no válida');
  const n = Number(req.body.followers);
  if (!Number.isFinite(n) || n < 0 || n > 1e9) throw fail(400, 'Número de seguidores no válido');
  await q(`insert into channel_stats (channel, on_date, followers, source) values ($1, $2, $3, 'manual')
           on conflict (channel, on_date) do update set followers = excluded.followers, source = 'manual'`, [channel, on, Math.round(n)]);
  res.json({ ok: true });
}));

// Redes (Zernio): cuentas, seguidores y publicaciones con sus métricas.
let zernioEnCurso = null;
const sincronizarZernio = () => (zernioEnCurso ??= syncZernio().finally(() => { zernioEnCurso = null; }));
app.get('/api/estadisticas/redes', ...staff, wrap(async (req, res) => {
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.desde || '')) ? req.query.desde : '2000-01-01';
  res.json({ zernio: publicZernio(await zernioConfig()), ...(await resumenRedes(desde)) });
}));
app.post('/api/estadisticas/redes/sincronizar', ...staff, wrap(async (_req, res) => res.json({ resultado: await sincronizarZernio() })));

// ───────── Ajustes (solo administración) ─────────
app.get('/api/ajustes/notion', ...admins, wrap(async (_req, res) => res.json({ notion: publicConfig(await notionConfig()) })));
app.put('/api/ajustes/notion', ...admins, wrap(async (req, res) => {
  await saveNotionConfig({ token: req.body.token, data_source_id: req.body.data_source_id });
  res.json({ notion: publicConfig(await notionConfig()) });
}));
app.post('/api/ajustes/notion/probar', ...admins, wrap(async (_req, res) => res.json(await testNotion())));

// Zernio (estadísticas de LinkedIn, YouTube e Instagram)
app.get('/api/ajustes/zernio', ...admins, wrap(async (_req, res) => res.json({ zernio: publicZernio(await zernioConfig()) })));
app.put('/api/ajustes/zernio', ...admins, wrap(async (req, res) => {
  await saveZernioConfig({ token: req.body.token });
  res.json({ zernio: publicZernio(await zernioConfig()) });
}));
app.post('/api/ajustes/zernio/probar', ...admins, wrap(async (_req, res) => res.json(await testZernio())));
app.get('/api/ajustes/zernio/cuentas', ...admins, wrap(async (_req, res) => res.json({ cuentas: await listaCuentas() })));
app.patch('/api/ajustes/zernio/cuentas/:id', ...admins, wrap(async (req, res) => { await cambiarCuenta(req.params.id, req.body); res.json({ cuentas: await listaCuentas() }); }));

// AVANIA Funnels (correos enviados de la subcuenta de AVANIA)
let funnelsEnCurso = null;
const sincronizarFunnels = () => (funnelsEnCurso ??= syncFunnels().finally(() => { funnelsEnCurso = null; }));
app.get('/api/ajustes/funnels', ...admins, wrap(async (_req, res) => res.json({ funnels: publicFunnels(await funnelsConfig()), campañas: await listaCampañas() })));
app.put('/api/ajustes/funnels', ...admins, wrap(async (req, res) => {
  await saveFunnelsConfig({ token: req.body.token, location_id: req.body.location_id });
  res.json({ funnels: publicFunnels(await funnelsConfig()) });
}));
app.post('/api/ajustes/funnels/probar', ...admins, wrap(async (_req, res) => res.json(await testFunnels())));
app.post('/api/ajustes/funnels/sincronizar', ...admins, wrap(async (_req, res) => res.json({ resultado: await sincronizarFunnels(), campañas: await listaCampañas() })));
app.patch('/api/ajustes/funnels/campanas/:id', ...admins, wrap(async (req, res) => {
  await enlazarCampaña(req.params.id, { piece_id: req.body.piece_id || null, crear: req.body.crear === true });
  res.json({ campañas: await listaCampañas() });
}));

// Correo de cada mañana
app.get('/api/ajustes/resumen', ...admins, wrap(async (_req, res) => {
  const cfg = await resumenConfig();
  const preview = buildResumen(await agenda());
  res.json({ resumen: cfg, asunto_de_hoy: preview?.subject || null });
}));
app.put('/api/ajustes/resumen', ...admins, wrap(async (req, res) => { await saveResumenConfig(req.body); res.json({ resumen: await resumenConfig() }); }));
app.post('/api/ajustes/resumen/prueba', ...admins, wrap(async (req, res) => {
  if (tooMany(`resumen:${req.user.id}`, 5, 10 * 60e3)) throw fail(429, 'Demasiadas pruebas seguidas. Espera unos minutos.');
  res.json(await sendResumen({ to: req.user.email, force: true }));
}));
// Vista previa del correo; con ?fecha=AAAA-MM-DD, el de ese día.
app.get('/api/ajustes/resumen/vista', ...admins, wrap(async (req, res) => {
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha || '') ? req.query.fecha : undefined;
  const m = buildResumen(await agenda(fecha));
  res.type('html').send(m ? m.html : '<p style="font-family:system-ui;padding:20px">Hoy no hay nada que contar: no se mandaría correo.</p>');
}));

// ───────── Usuarios del equipo (solo administración) ─────────
const ROLES = ['super_admin', 'admin', 'member'];
app.get('/api/usuarios', ...admins, wrap(async (_req, res) => {
  res.json({ usuarios: (await q('select id, email, name, role, active, must_change_password, created_at from team_users order by active desc, coalesce(nullif(name, \'\'), email)')).rows });
}));
app.post('/api/usuarios', ...admins, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, 'Correo no válido');
  const role = ROLES.includes(req.body.role) ? req.body.role : 'member';
  if (role === 'super_admin' && req.user.role !== 'super_admin') throw fail(403, 'Solo un superadministrador puede crear otro');
  if ((await q('select 1 from team_users where email = $1', [email])).rowCount) throw fail(409, 'Ya hay un usuario con ese correo');
  const temp = randomToken(9);
  await q('insert into team_users (email, name, role, password_hash) values ($1,$2,$3,$4)', [email, String(req.body.name || '').trim().slice(0, 120), role, hashPassword(temp)]);
  res.status(201).json({ temporal: temp });
}));
app.patch('/api/usuarios/:id', ...admins, wrap(async (req, res) => {
  if (!isUuid(req.params.id)) throw fail(404, 'No encontrado');
  const u = (await q('select * from team_users where id = $1', [req.params.id])).rows[0];
  if (!u) throw fail(404, 'No encontrado');
  if (u.role === 'super_admin' && req.user.role !== 'super_admin') throw fail(403, 'No puedes cambiar a un superadministrador');
  if (u.id === req.user.id && ('active' in req.body || 'role' in req.body)) throw fail(400, 'No puedes cambiar tu propio rol ni desactivarte');
  let temporal;
  if ('role' in req.body) {
    if (!ROLES.includes(req.body.role)) throw fail(400, 'Rol no válido');
    if (req.body.role === 'super_admin' && req.user.role !== 'super_admin') throw fail(403, 'Solo un superadministrador puede dar ese rol');
    await q('update team_users set role = $1 where id = $2', [req.body.role, u.id]);
  }
  if ('active' in req.body) { await q('update team_users set active = $1 where id = $2', [Boolean(req.body.active), u.id]); if (!req.body.active) await q('delete from sessions where user_id = $1', [u.id]); }
  if (req.body.reset_password) {
    temporal = randomToken(9);
    await q('update team_users set password_hash = $1, must_change_password = true where id = $2', [hashPassword(temporal), u.id]);
    await q('delete from sessions where user_id = $1', [u.id]);
  }
  res.json({ ok: true, ...(temporal ? { temporal } : {}) });
}));

// ───────── Errores y archivos ─────────
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe' }));
app.use(express.static(PUBLIC, { index: 'index.html', extensions: ['html'], setHeaders: (res, p) => { if (/\.(js|css|html)$/.test(p)) res.setHeader('Cache-Control', 'no-cache'); } }));
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.status ? 'Error del servidor' : err.message });
});

if (!process.env.MARKETING_NO_LISTEN) {
  const port = Number(process.env.PORT || 3005);
  app.listen(port, '127.0.0.1', () => console.log(`Avania Marketing en 127.0.0.1:${port}`));
  // Si Notion está conectado, se sincroniza solo cada 10 minutos (además del botón «Traer de Notion»).
  setInterval(async () => {
    try { if ((await notionConfig()).has_token) await syncNotion(); } catch (e) { console.error('sincronización con Notion:', e.message); }
  }, 10 * 60e3).unref();
  // Zernio: estadísticas de redes cada 6 horas (y al arrancar, si hace más de 6 horas de la última).
  const tickZernio = async () => {
    try {
      const c = await zernioConfig();
      if (c.has_token && (!c.last_sync || Date.now() - Date.parse(c.last_sync) > 6 * 3600e3 - 60e3)) await sincronizarZernio();
    } catch (e) { console.error('estadísticas de Zernio:', e.message); }
  };
  // Una sola vez (29-nov-2026): nuevo flujo de Contenidos. Borra las tareas, coloca cada formato en su día, trae lo de
  // Funnels y Zernio (enviado, publicado y programado), crea las derivadas y pone a cada pieza su tarea.
  setTimeout(async () => {
    try {
      if ((await q("select 1 from settings where key = 'replan_flujo_2026_11_29'")).rowCount) return;
      const r = await replanificar({ antesDeTareas: async () => {
        const out = {};
        try { if ((await funnelsConfig()).has_token) out.funnels = await sincronizarFunnels(); } catch (e) { out.funnels = { error: e.message }; }
        try { if ((await zernioConfig()).has_token) out.zernio = await sincronizarZernio(); } catch (e) { out.zernio = { error: e.message }; }
        return out;
      } });
      await q("insert into settings (key, value) values ('replan_flujo_2026_11_29', $1::jsonb) on conflict (key) do nothing", [JSON.stringify({ at: new Date().toISOString(), ...r })]);
      console.log('nuevo flujo de Contenidos aplicado:', JSON.stringify(r));
    } catch (e) { console.error('nuevo flujo de Contenidos:', e.message); }
  }, 5e3).unref();
  // AVANIA Funnels: correos enviados, cada 6 horas.
  const tickFunnels = async () => {
    try {
      const c = await funnelsConfig();
      if (c.has_token && c.location_id && (!c.last_sync || Date.now() - Date.parse(c.last_sync) > 6 * 3600e3 - 60e3)) await sincronizarFunnels();
    } catch (e) { console.error('correos de AVANIA Funnels:', e.message); }
  };
  setTimeout(tickFunnels, 45e3).unref();
  setInterval(tickFunnels, 30 * 60e3).unref();
  setTimeout(tickZernio, 30e3).unref();
  setInterval(tickZernio, 30 * 60e3).unref();
  // Correo de cada mañana: se mira cada minuto si ya es la hora (y si hoy aún no ha salido).
  setInterval(() => tickResumen().catch((e) => console.error('resumen diario:', e.message)), 60e3).unref();
}
