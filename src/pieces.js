// Contenidos: campos de una pieza, valores permitidos y paso a/desde las propiedades de Notion.
export const ESTADOS = ['Idea', 'Aprobada', 'Guion', 'Grabado', 'Editado', 'Programado', 'Publicado', 'Revisado'];
export const FORMATOS = ['Vídeo largo', 'Short', 'Reel', 'Carrusel', 'Post', 'Story', 'Post LinkedIn', 'Vídeo LinkedIn', 'Correo'];
// Canales y series no están aquí: viven en la tabla `options` y se pueden añadir (ver optionsOf en index.js).
export const RESULTADOS = ['Pendiente', 'Funcionó', 'No funcionó'];

// columna en Postgres → [propiedad en Notion, tipo]
export const MAP = {
  title: ['Título', 'title'], status: ['Estado', 'status'], format: ['Formato', 'select'], channel: ['Canal', 'select'], series: ['Serie', 'select'],
  publish_on: ['Fecha de publicación', 'date'], my_task: ['Mi tarea', 'rich_text'], task_on: ['Fecha de mi tarea', 'date'],
  published_url: ['Enlace publicado', 'url'], drive_url: ['Archivo en Drive', 'url'], copy: ['Copy', 'rich_text'], result: ['Resultado', 'select'],
  views: ['Vistas', 'number'], interactions: ['Interacciones', 'number'], contacts: ['Contactos generados', 'number'], retention: ['Retención', 'number'],
  result_notes: ['Notas de resultado', 'rich_text'],
};
// Métricas que no están en Notion (solo aquí): las del panel de Estadísticas.
export const EXTRA_METRICS = ['impressions', 'reactions', 'comments', 'shares', 'clicks', 'watch_minutes'];
export const METRICS = ['views', 'interactions', 'contacts', 'retention', ...EXTRA_METRICS];
export const FIELDS = [...Object.keys(MAP), ...EXTRA_METRICS, 'parent_id', 'script'];   // script: el guion (solo aquí, sql/007)

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (msg) => Object.assign(new Error(msg), { status: 400 });
const txt = (v, max) => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null; };
// Devuelve el nombre tal como está en la lista (sin distinguir mayúsculas: «instagram» → «Instagram»).
const oneOf = (v, list, label) => {
  const s = txt(v, 200); if (!s) return null;
  const hit = list.find((x) => x.toLowerCase() === s.toLowerCase());
  if (!hit) throw fail(`${label} no válido`);
  return hit;
};
const url = (v, label) => { const s = txt(v, 2000); if (s && !/^https:\/\//i.test(s)) throw fail(`${label}: tiene que empezar por https://`); return s; };
const num = (v, label) => { if (v === '' || v == null) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw fail(`${label}: número no válido`); return n; };
const day = (v, label) => { const s = txt(v, 10); if (s && !DATE.test(s)) throw fail(`${label}: fecha no válida`); return s; };
export const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

// Limpia lo que llega del navegador. Solo devuelve las claves presentes (para poder cambiar un campo suelto).
// `canales` y `series`: las listas vigentes (de la tabla options).
export function cleanPiece(body, { partial = true, canales = [], series = [] } = {}) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  const set = (k, fn) => { if (has(k) || !partial) out[k] = fn(body[k]); };
  set('title', (v) => { const s = txt(v, 300); if (!s) throw fail('Falta el título'); return s; });
  set('status', (v) => oneOf(v || 'Idea', ESTADOS, 'Estado'));
  set('format', (v) => oneOf(v, FORMATOS, 'Formato'));
  set('channel', (v) => oneOf(v, canales, 'Canal'));
  set('series', (v) => oneOf(v, series, 'Serie'));
  set('result', (v) => oneOf(v, RESULTADOS, 'Resultado'));
  set('publish_on', (v) => day(v, 'Fecha de publicación'));
  set('task_on', (v) => day(v, 'Fecha de la tarea'));
  set('my_task', (v) => txt(v, 2000));
  set('copy', (v) => txt(v, 20000));
  set('script', (v) => txt(v, 60000));
  set('result_notes', (v) => txt(v, 20000));
  set('published_url', (v) => url(v, 'Enlace publicado'));
  set('drive_url', (v) => url(v, 'Archivo'));
  set('views', (v) => num(v, 'Vistas'));
  set('interactions', (v) => num(v, 'Interacciones'));
  set('contacts', (v) => num(v, 'Contactos generados'));
  set('impressions', (v) => num(v, 'Impresiones'));
  set('reactions', (v) => num(v, 'Reacciones'));
  set('comments', (v) => num(v, 'Comentarios'));
  set('shares', (v) => num(v, 'Compartidos'));
  set('clicks', (v) => num(v, 'Clics'));
  set('watch_minutes', (v) => num(v, 'Minutos vistos'));
  set('retention', (v) => { const n = num(v, 'Retención'); if (n != null && n > 1) throw fail('Retención: escribe un valor entre 0 y 100 %'); return n; });
  set('parent_id', (v) => { if (!v) return null; if (!isUuid(v)) throw fail('Pieza madre no válida'); return v; });
  return out;
}

// ───────── Notion → fila ─────────
const plain = (arr) => (arr || []).map((t) => t.plain_text ?? t.text?.content ?? '').join('');
export function fromNotionPage(page) {
  const p = page.properties || {};
  const out = {};
  for (const [col, [name, type]] of Object.entries(MAP)) {
    const v = p[name];
    if (!v) { out[col] = null; continue; }
    if (type === 'title') out[col] = plain(v.title) || 'Sin título';
    else if (type === 'rich_text') out[col] = plain(v.rich_text) || null;
    else if (type === 'status') out[col] = v.status?.name || 'Idea';
    else if (type === 'select') out[col] = v.select?.name || null;
    else if (type === 'date') out[col] = v.date?.start ? v.date.start.slice(0, 10) : null;
    else if (type === 'url') out[col] = v.url || null;
    else if (type === 'number') out[col] = v.number ?? null;
  }
  if (!ESTADOS.includes(out.status)) out.status = 'Idea';
  out.parent_notion = (p['Sale de']?.relation || []).map((r) => r.id.replace(/-/g, ''))[0] || null;
  out.notion_id = page.id.replace(/-/g, '');
  out.notion_edited_at = page.last_edited_time || null;
  return out;
}

// ───────── fila → Notion ─────────
const rich = (s) => { const t = String(s || ''); const parts = []; for (let i = 0; i < t.length; i += 1900) parts.push({ type: 'text', text: { content: t.slice(i, i + 1900) } }); return parts; };
export function toNotionProps(row, keys = Object.keys(MAP), parentNotionId) {
  const props = {};
  for (const col of keys) {
    if (!MAP[col]) continue;
    const [name, type] = MAP[col]; const v = row[col];
    if (type === 'title') props[name] = { title: rich(v) };
    else if (type === 'rich_text') props[name] = { rich_text: rich(v) };
    else if (type === 'status') props[name] = { status: { name: v || 'Idea' } };
    else if (type === 'select') props[name] = { select: v ? { name: v } : null };
    else if (type === 'date') props[name] = { date: v ? { start: v } : null };
    else if (type === 'url') props[name] = { url: v || null };
    else if (type === 'number') props[name] = { number: v ?? null };
  }
  if (parentNotionId !== undefined) props['Sale de'] = { relation: parentNotionId ? [{ id: parentNotionId }] : [] };
  return props;
}
