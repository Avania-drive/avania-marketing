// Enlace con la base de Notion «Calendario de contenidos».
// - La clave de Notion se pega en Ajustes → Notion y se guarda cifrada en la tabla settings (nunca en el .env).
// - Traer de Notion: lo de Notion pisa lo de aquí, salvo las piezas con un cambio local aún sin subir.
// - Cada cambio hecho aquí se sube a Notion al momento; si falla, queda marcado y se reintenta en la siguiente sincronización.
import { aplicarFlujo } from './flujo.js';
import { q } from './db.js';
import { encryptSecret, decryptSecret } from './crypto.js';
import { fromNotionPage, toNotionProps, MAP } from './pieces.js';
import { addMissingOptions } from './options.js';

export const DEFAULT_DATA_SOURCE = '424e76e6-16b3-81cf-960b-000b9e3b97f5';
const API = 'https://api.notion.com/v1';
const VERSION = '2025-09-03';
const KEY = 'notion';

export async function notionConfig() {
  const r = (await q('select value, secret from settings where key = $1', [KEY])).rows[0];
  const value = r?.value || {};
  return { data_source_id: value.data_source_id || DEFAULT_DATA_SOURCE, has_token: Boolean(r?.secret), last_sync: value.last_sync || null, last_error: value.last_error || null, last_result: value.last_result || null, _secret: r?.secret || null };
}
export const publicConfig = ({ _secret, ...c }) => c;

async function setValue(patch) {
  await q(`insert into settings (key, value) values ($1, $2::jsonb)
           on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`, [KEY, JSON.stringify(patch)]);
}
export async function saveNotionConfig({ token, data_source_id }) {
  if (data_source_id !== undefined) {
    const id = String(data_source_id || '').replace(/^collection:\/\//, '').trim();
    if (!/^[0-9a-f-]{32,36}$/i.test(id)) throw Object.assign(new Error('Identificador de la base de Notion no válido'), { status: 400 });
    await setValue({ data_source_id: id });
  }
  if (token !== undefined) {
    const t = String(token || '').trim();
    if (t && !/^(ntn_|secret_)[A-Za-z0-9]{20,}$/.test(t)) throw Object.assign(new Error('Esa clave no parece de Notion (empieza por ntn_ o secret_)'), { status: 400 });
    await q(`insert into settings (key, secret) values ($1, $2) on conflict (key) do update set secret = excluded.secret, updated_at = now()`, [KEY, t ? encryptSecret(t) : null]);
  }
}

async function call(cfg, method, path, body) {
  if (!cfg._secret) throw Object.assign(new Error('Notion no está conectado'), { status: 409 });
  const r = await fetch(API + path, {
    method, headers: { Authorization: `Bearer ${decryptSecret(cfg._secret)}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Notion respondió ${r.status}: ${j.message || 'error'}`), { status: 502 });
  return j;
}

export async function testNotion() {
  const cfg = await notionConfig();
  const ds = await call(cfg, 'GET', `/data_sources/${cfg.data_source_id}`);
  return { title: (ds.title || []).map((t) => t.plain_text).join('') || 'Base de Notion' };
}

const uuidOf = (hex) => hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

// Sube una pieza (entera o solo algunos campos). Crea la página si aún no existe en Notion.
export async function pushPiece(id, keys) {
  const cfg = await notionConfig();
  if (!cfg.has_token) return { skipped: true };
  const row = (await q('select p.*, m.notion_id parent_notion from pieces p left join pieces m on m.id = p.parent_id where p.id = $1', [id])).rows[0];
  if (!row) return { skipped: true };
  const fields = keys ? keys.filter((k) => MAP[k]) : Object.keys(MAP);
  const withParent = !keys || keys.includes('parent_id');
  const parent = withParent ? (row.parent_notion ? uuidOf(row.parent_notion) : null) : undefined;
  try {
    if (row.notion_id) {
      const page = await call(cfg, 'PATCH', `/pages/${uuidOf(row.notion_id)}`, { properties: toNotionProps(row, fields, parent), ...(row.archived ? { in_trash: true } : {}) });
      await q('update pieces set notion_pending = false, notion_edited_at = $2 where id = $1', [id, page.last_edited_time || null]);
    } else if (!row.archived) {
      const page = await call(cfg, 'POST', '/pages', { parent: { type: 'data_source_id', data_source_id: cfg.data_source_id }, properties: toNotionProps(row, Object.keys(MAP), parent ?? null) });
      await q('update pieces set notion_id = $2, notion_pending = false, notion_edited_at = $3 where id = $1', [id, page.id.replace(/-/g, ''), page.last_edited_time || null]);
    }
    return { ok: true };
  } catch (e) {
    await q('update pieces set notion_pending = true where id = $1', [id]);
    return { ok: false, error: e.message };
  }
}

let running = null;
// Sincronización completa: primero sube lo pendiente, luego trae todo de Notion.
export function syncNotion() {
  if (!running) running = doSync().finally(() => { running = null; });
  return running;
}
async function doSync() {
  const cfg = await notionConfig();
  if (!cfg.has_token) throw Object.assign(new Error('Notion no está conectado. Pega la clave en Ajustes.'), { status: 409 });
  const res = { subidas: 0, nuevas: 0, actualizadas: 0, archivadas: 0, fallos: 0 };
  try {
    for (const { id } of (await q('select id from pieces where notion_pending')).rows) {
      const r = await pushPiece(id); if (r.ok) res.subidas++; else res.fallos++;
    }
    const pages = []; let cursor;
    do {
      const j = await call(cfg, 'POST', `/data_sources/${cfg.data_source_id}/query`, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
      pages.push(...(j.results || []).filter((p) => p.object === 'page' && !p.in_trash && !p.archived));
      cursor = j.has_more ? j.next_cursor : null;
    } while (cursor);
    const seen = new Set(); const parents = []; const cambiadas = [];
    for (const page of pages) {
      const row = fromNotionPage(page); seen.add(row.notion_id); parents.push([row.notion_id, row.parent_notion]);
      const cur = (await q('select id, notion_pending from pieces where notion_id = $1', [row.notion_id])).rows[0];
      const cols = Object.keys(MAP);
      if (!cur) {
        await q(`insert into pieces (notion_id, notion_edited_at, ${cols.join(', ')}) values ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')})`, [row.notion_id, row.notion_edited_at, ...cols.map((c) => row[c])]);
        res.nuevas++;
      } else if (!cur.notion_pending) {
        const r = await q(`update pieces set ${cols.map((c, i) => `${c} = $${i + 3}`).join(', ')}, notion_edited_at = $2, archived = false, updated_at = now()
                           where id = $1 and (notion_edited_at is distinct from $2 or archived)`, [cur.id, row.notion_edited_at, ...cols.map((c) => row[c])]);
        if (r.rowCount) { res.actualizadas++; cambiadas.push(cur.id); }
      }
    }
    for (const [child, parent] of parents) {
      await q(`update pieces c set parent_id = (select id from pieces where notion_id = $2) where c.notion_id = $1 and not c.notion_pending
               and c.parent_id is distinct from (select id from pieces where notion_id = $2)`, [child, parent]);
    }
    // Lo cambiado en Notion sigue el flujo: su tarea al día y sus derivadas (se suben a Notion en la próxima vuelta).
    for (const id of cambiadas) await aplicarFlujo(id);
    // Lo que se borró en Notion se archiva aquí (no se borra).
    const gone = await q('update pieces set archived = true, updated_at = now() where notion_id is not null and not archived and not notion_pending and not (notion_id = any($1::text[]))', [[...seen]]);
    res.archivadas = gone.rowCount;
    await addMissingOptions();   // un canal o una serie nuevos creados en Notion pasan a las listas
    await setValue({ last_sync: new Date().toISOString(), last_error: null, last_result: res });
    return res;
  } catch (e) {
    await setValue({ last_sync: new Date().toISOString(), last_error: e.message });
    throw e;
  }
}
