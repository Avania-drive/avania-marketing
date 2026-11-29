// Enlace con AVANIA Funnels para saber qué correos han salido de verdad y cuándo.
// - Hace falta el ID de la subcuenta de AVANIA y un token de integración privada (pit-…) con permiso de solo lectura
//   de campañas de correo (emails/schedule.readonly). El token se guarda cifrado en settings (nunca en el .env).
// - Cada 6 horas (y con «Traer de Funnels» en Ajustes) se leen las campañas de correo de esa subcuenta y se cruzan con
//   las piezas de formato Correo: la enviada pasa la pieza a «Publicado» con la fecha real; la programada, a «Programado».
// - La API no da la hora exacta de envío: para una campaña enviada se toma su última actualización (que es el envío).
import { q } from './db.js';
import { encryptSecret, decryptSecret } from './crypto.js';

const API = process.env.FUNNELS_API_URL || 'https://services.leadconnectorhq.com';
const KEY = 'funnels';
const ESTADOS = ['Idea', 'Aprobada', 'Guion', 'Grabado', 'Editado', 'Programado', 'Publicado', 'Revisado'];
const idx = (s) => ESTADOS.indexOf(s);
// Día en Madrid (lo que se ve en el calendario), no en UTC.
const diaMadrid = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(ts));

export async function funnelsConfig() {
  const r = (await q('select value, secret from settings where key = $1', [KEY])).rows[0];
  const v = r?.value || {};
  return { has_token: Boolean(r?.secret), location_id: v.location_id || '', last_test: v.last_test || null, last_sync: v.last_sync || null,
    last_error: v.last_error || null, last_result: v.last_result || null, _secret: r?.secret || null };
}
export const publicFunnels = ({ _secret, ...c }) => c;

async function setValue(patch) {
  await q(`insert into settings (key, value) values ($1, $2::jsonb)
           on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`, [KEY, JSON.stringify(patch)]);
}

export async function saveFunnelsConfig({ token, location_id }) {
  if (location_id !== undefined) {
    const l = String(location_id || '').trim();
    if (l && !/^[A-Za-z0-9]{10,40}$/.test(l)) throw Object.assign(new Error('Ese ID de subcuenta no parece bueno: son letras y números, sin espacios (por ejemplo ve9EPM428h8vShlRW1KT).'), { status: 400 });
    await setValue({ location_id: l, last_test: null });
  }
  if (token !== undefined) {
    const t = String(token || '').trim();
    if (t && !/^pit-[A-Za-z0-9-]{20,}$/.test(t)) throw Object.assign(new Error('Ese token no parece de una integración privada de AVANIA Funnels (empieza por pit-).'), { status: 400 });
    await q(`insert into settings (key, secret) values ($1, $2) on conflict (key) do update set secret = excluded.secret, updated_at = now()`, [KEY, t ? encryptSecret(t) : null]);
    await setValue({ last_test: null });
  }
}

async function call(cfg, path) {
  if (!cfg._secret || !cfg.location_id) throw Object.assign(new Error('AVANIA Funnels no está conectado (faltan el token o el ID de la subcuenta).'), { status: 409 });
  for (let intento = 0; ; intento++) {
    const r = await fetch(API + path, { headers: { Authorization: `Bearer ${decryptSecret(cfg._secret)}`, Version: '2023-02-21', Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (r.status === 429 && intento < 3) { await new Promise((ok) => setTimeout(ok, Math.min(Number(r.headers.get('retry-after')) || 2, 20) * 1000)); continue; }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) throw Object.assign(new Error('AVANIA Funnels no acepta ese token. Revisa que esté bien copiado y que la integración siga activa.'), { status: 400 });
    if (r.status === 403) throw Object.assign(new Error('El token no tiene permiso para esa subcuenta o le falta el permiso de campañas de correo (emails/schedule.readonly).'), { status: 400 });
    if (r.status === 400 && /location/i.test(JSON.stringify(j))) throw Object.assign(new Error('AVANIA Funnels no reconoce ese ID de subcuenta.'), { status: 400 });
    if (!r.ok) throw Object.assign(new Error(`AVANIA Funnels respondió ${r.status}: ${[].concat(j.message || j.error || 'error').join(', ')}`), { status: 502 });
    return j;
  }
}

// Todas las campañas de correo de la subcuenta (de 20 en 20, hasta 1.000).
async function campañas(cfg) {
  const loc = encodeURIComponent(cfg.location_id), out = [];
  for (let offset = 0; offset < 1000; offset += 20) {
    const j = await call(cfg, `/emails/public/v2/locations/${loc}/campaigns/emails?limit=20&offset=${offset}&status=all`);
    const page = j.campaigns || [];
    out.push(...page);
    if (page.length < 20 || out.length >= (j.total ?? Infinity)) break;
  }
  return out.filter((c) => !c.deleted);
}

export async function testFunnels() {
  const cfg = await funnelsConfig();
  const loc = encodeURIComponent(cfg.location_id);
  const j = await call(cfg, `/emails/public/v2/locations/${loc}/campaigns/emails?limit=1&status=all`);
  const last_test = { at: new Date().toISOString(), campañas: j.total ?? (j.campaigns || []).length };
  await setValue({ last_test });
  return last_test;
}

// «Correo 3 — …», «Correo 3: …», «correo nº 3»… → 3
const numCorreo = (t) => { const m = String(t || '').match(/correo\s*(?:n[º°o.]?\s*)?(\d{1,3})\b/i); return m ? Number(m[1]) : null; };
// «Youtube VIDEO 2 …» o «(anuncia el vídeo 2)» → 2
const numVideo = (t) => { const m = String(t || '').match(/v[ií]deo\s*(\d{1,3})\b/i); return m ? Number(m[1]) : null; };
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// Reenvío a los que no abrieron: es el mismo correo, no una pieza nueva.
const esReenvio = (c) => /resend|reenv/i.test(c.name || '');
// Desde cuándo se crean piezas para campañas enviadas sin pieza (lo anterior no estaba en el calendario).
const CREAR_DESDE = '2026-11-01';

// Pieza de Contenidos que corresponde a una campaña: la ya enlazada, la del mismo número de correo,
// la que anuncia el mismo vídeo, o la del mismo asunto/título.
function buscarPieza(c, piezas, enlazada) {
  if (enlazada && piezas.some((p) => p.id === enlazada)) return enlazada;
  const una = (lista) => (lista.length === 1 ? lista[0].id : null);
  const n = numCorreo(c.name);
  if (n != null) { const id = una(piezas.filter((x) => numCorreo(x.title) === n)); if (id) return id; }
  const v = numVideo(c.name);
  if (v != null) { const id = una(piezas.filter((x) => numVideo(x.title) === v)); if (id) return id; }
  const nn = norm(String(c.name).replace(/\[[^\]]*\]/g, '').replace(/resend.*$/i, '').replace(/\(clone\)/i, '')), ns = norm(c.subject);
  return una(piezas.filter((x) => (ns && norm(x.copy) === ns) || (nn && (norm(x.title) === nn || (norm(x.title).includes(nn) && nn.length > 12)))));
}

export async function syncFunnels() {
  const cfg = await funnelsConfig();
  if (!cfg.has_token || !cfg.location_id) throw Object.assign(new Error('AVANIA Funnels no está conectado'), { status: 409 });
  try {
    const lista = (await campañas(cfg)).sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')));
    const antes = new Map((await q('select id, piece_id from email_campaigns')).rows.map((r) => [r.id, r.piece_id]));
    const piezas = (await q("select id, title, copy, status, publish_on::text as publish_on, notion_id from pieces where not archived and (format = 'Correo' or channel = 'Email')")).rows;
    const res = { campañas: lista.length, enviadas: 0, programadas: 0, piezas_cambiadas: 0, piezas_creadas: 0, sin_pieza: 0 };
    const vistos = [], porPieza = new Map();   // pieza → { dia (el primer envío), programada }
    for (const c of lista) {
      vistos.push(c.id);
      const enviada = c.status === 'sent', programada = ['scheduled', 'processing'].includes(c.status);
      if (enviada && !esReenvio(c)) res.enviadas++; if (programada && !esReenvio(c)) res.programadas++;
      const dia = enviada && c.updatedAt ? diaMadrid(c.updatedAt) : null;
      let pieza = buscarPieza(c, piezas, antes.get(c.id));
      // Correo enviado desde noviembre sin pieza (y que no es un reenvío): se crea para que esté en el calendario.
      if (!pieza && enviada && !esReenvio(c) && dia >= CREAR_DESDE) {
        const titulo = String(c.name || 'Correo').replace(/^\s*\[[^\]]*\]\s*/, '').trim() || 'Correo';
        pieza = (await q(`insert into pieces (title, format, channel, status, publish_on, notion_pending) values ($1, 'Correo', 'Email', 'Publicado', $2, true) returning id`, [titulo, dia])).rows[0].id;
        await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [pieza, `Creada desde AVANIA Funnels: correo «${c.name}» enviado el ${dia}.`]);
        piezas.push({ id: pieza, title: titulo, status: 'Publicado', publish_on: dia, copy: null });
        res.piezas_creadas++;
      }
      if (!pieza && (enviada || programada) && !esReenvio(c)) res.sin_pieza++;
      await q(`insert into email_campaigns (id, name, status, campaign_type, sent_on, created_at, updated_at, piece_id, synced_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8, now())
               on conflict (id) do update set name = excluded.name, status = excluded.status, campaign_type = excluded.campaign_type, sent_on = excluded.sent_on,
                 created_at = excluded.created_at, updated_at = excluded.updated_at, piece_id = excluded.piece_id, synced_at = now()`,
      [c.id, c.name || 'Sin nombre', c.status || null, c.campaignType || null, dia, c.createdAt || null, c.updatedAt || null, pieza]);
      if (!pieza) continue;
      const pp = porPieza.get(pieza) || {};
      if (dia && (!pp.dia || dia < pp.dia)) pp.dia = dia;
      if (programada) pp.programada = true;
      porPieza.set(pieza, pp);
    }
    for (const [pieza, { dia, programada }] of porPieza) {
      const p = piezas.find((x) => x.id === pieza);
      let cambio = null;
      if (dia && (idx(p.status) < idx('Publicado') || p.publish_on !== dia)) {
        const status = idx(p.status) < idx('Publicado') ? 'Publicado' : p.status;
        await q(`update pieces set status = $2, publish_on = $3, my_task = case when $2 = 'Publicado' then null else my_task end, task_on = case when $2 = 'Publicado' then null else task_on end,
                   updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1`, [pieza, status, dia]);
        cambio = `AVANIA Funnels: el correo salió el ${dia}${p.publish_on && p.publish_on !== dia ? ` (estaba para el ${p.publish_on})` : ''}${status !== p.status ? `; pasa de «${p.status}» a «Publicado»` : ''}.`;
      } else if (!dia && programada && idx(p.status) < idx('Programado')) {
        await q(`update pieces set status = 'Programado', my_task = null, task_on = null, updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1`, [pieza]);
        cambio = `AVANIA Funnels: el correo está programado; pasa de «${p.status}» a «Programado».`;
      }
      if (cambio) { await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [pieza, cambio]); res.piezas_cambiadas++; }
    }
    await q('delete from email_campaigns where not (id = any($1::text[]))', [vistos]);
    await setValue({ last_sync: new Date().toISOString(), last_error: null, last_result: res });
    return res;
  } catch (e) {
    await setValue({ last_sync: new Date().toISOString(), last_error: e.message });
    throw e;
  }
}

// Para Ajustes: las campañas leídas con su pieza (o sin ella).
export async function listaCampañas() {
  return (await q(`select c.id, c.name, c.status, c.sent_on::text as sent_on, c.updated_at, c.piece_id, p.title as piece_title, p.publish_on::text as piece_publish_on
                   from email_campaigns c left join pieces p on p.id = c.piece_id
                   order by coalesce(c.sent_on, c.updated_at::date) desc nulls last, c.name`)).rows;
}

// Enlazar a mano una campaña con una pieza (o crear la pieza si no hay ninguna).
export async function enlazarCampaña(id, { piece_id, crear }) {
  const c = (await q('select * from email_campaigns where id = $1', [id])).rows[0];
  if (!c) throw Object.assign(new Error('Esa campaña no está en la última lectura'), { status: 404 });
  let pieza = piece_id || null;
  if (crear) {
    pieza = (await q(`insert into pieces (title, format, channel, status, publish_on) values ($1, 'Correo', 'Email', $2, $3) returning id`,
      [c.name, c.status === 'sent' ? 'Publicado' : ['scheduled', 'processing'].includes(c.status) ? 'Programado' : 'Idea', c.sent_on])).rows[0].id;
    await q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [pieza, 'Creada desde una campaña de AVANIA Funnels.']);
  } else if (pieza && (!/^[0-9a-f-]{36}$/i.test(pieza) || !(await q("select 1 from pieces where id = $1 and not archived", [pieza])).rowCount)) {
    throw Object.assign(new Error('Esa pieza no existe'), { status: 400 });
  }
  await q('update email_campaigns set piece_id = $2 where id = $1', [id, pieza]);
  if (pieza) await syncFunnels().catch(() => {});
}
