// Enlace con Zernio para las estadísticas de LinkedIn, YouTube e Instagram.
// - La clave (sk_…) se pega en Ajustes → Zernio y se guarda cifrada en la tabla settings (nunca en el .env).
// - Lo ideal es una clave limitada al perfil de AVANIA y de solo lectura. Si la clave ve también perfiles de clientes de
//   Avania Setex («setex-…»), sus cuentas NO se leen ni se guardan nunca: solo se cuentan para avisar en Ajustes.
// - Cada 6 horas (y con «Traer de Zernio» en Estadísticas) se traen seguidores y publicaciones del último año.
//   Si el enlace de una publicación coincide con el «Enlace publicado» de una pieza, sus métricas pasan a la pieza.
import { q } from './db.js';
import { encryptSecret, decryptSecret } from './crypto.js';
import { optionsOf } from './options.js';

const API = 'https://zernio.com/api/v1';
const KEY = 'zernio';
export const PLATAFORMAS = { linkedin: 'LinkedIn', youtube: 'YouTube', instagram: 'Instagram' };
const esCliente = (perfil) => /^setex-/i.test(String(perfil || ''));
const DAY = 864e5;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export async function zernioConfig() {
  const r = (await q('select value, secret from settings where key = $1', [KEY])).rows[0];
  const value = r?.value || {};
  return { has_token: Boolean(r?.secret), last_test: value.last_test || null, last_sync: value.last_sync || null, last_error: value.last_error || null, last_result: value.last_result || null, _secret: r?.secret || null };
}
export const publicZernio = ({ _secret, ...c }) => c;

async function setValue(patch) {
  await q(`insert into settings (key, value) values ($1, $2::jsonb)
           on conflict (key) do update set value = settings.value || excluded.value, updated_at = now()`, [KEY, JSON.stringify(patch)]);
}

export async function saveZernioConfig({ token }) {
  if (token === undefined) return;
  const t = String(token || '').trim();
  if (t && !/^sk_[A-Za-z0-9_-]{20,}$/.test(t)) throw Object.assign(new Error('Esa clave no parece de Zernio (empieza por sk_).'), { status: 400 });
  await q(`insert into settings (key, secret) values ($1, $2) on conflict (key) do update set secret = excluded.secret, updated_at = now()`, [KEY, t ? encryptSecret(t) : null]);
  await setValue({ last_test: null });
}

async function call(cfg, path) {
  if (!cfg._secret) throw Object.assign(new Error('Zernio no está conectado'), { status: 409 });
  for (let intento = 0; ; intento++) {
    const r = await fetch(API + path, { headers: { Authorization: `Bearer ${decryptSecret(cfg._secret)}` }, signal: AbortSignal.timeout(30000) });
    if (r.status === 429 && intento < 3) { await new Promise((ok) => setTimeout(ok, Math.min(Number(r.headers.get('retry-after')) || 2, 20) * 1000)); continue; }
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Zernio no acepta esa clave. Revisa que esté bien copiada y que no la hayas borrado en Zernio.'), { status: 400, zstatus: r.status });
    if (r.status === 402) throw Object.assign(new Error('Tu plan de Zernio no incluye estadísticas (falta el extra «Analytics»).'), { status: 409, zstatus: 402 });
    if (!r.ok) throw Object.assign(new Error(`Zernio respondió ${r.status}: ${j.error || j.message || 'error'}`), { status: 502, zstatus: r.status });
    return j;
  }
}

// Cuentas de LinkedIn, YouTube e Instagram que ve la clave, separando las de clientes (que no se tocan).
async function cuentas(cfg) {
  const { profiles = [] } = await call(cfg, '/profiles');
  const perfil = Object.fromEntries(profiles.map((p) => [p._id, p.name]));
  const { accounts = [] } = await call(cfg, '/accounts');
  const redes = accounts.filter((a) => PLATAFORMAS[a.platform] && a.isActive !== false)
    .map((a) => ({ id: a._id, platform: a.platform, name: a.displayName || a.username || 'Sin nombre', profile_name: perfil[a.profileId?._id || a.profileId] ?? null }));
  // Una cuenta cuyo perfil no se reconoce tampoco se lee: más vale no leer que leer la de un cliente.
  const nuestras = redes.filter((a) => a.profile_name && !esCliente(a.profile_name));
  return { perfiles: profiles.map((p) => p.name).filter(Boolean), nuestras, de_clientes: redes.length - nuestras.length };
}

// Canal de Contenidos que le toca a una cuenta nueva (se puede cambiar en Ajustes).
function canalPorDefecto(platform, canales) {
  const de = canales.filter((c) => c.toLowerCase().includes(platform));
  return de.length === 1 ? de[0] : null;
}

async function guardarCuentas(lista) {
  const { canales } = await optionsOf();
  for (const a of lista) {
    await q(`insert into social_accounts (id, platform, name, profile_name, channel) values ($1, $2, $3, $4, $5)
             on conflict (id) do update set platform = excluded.platform, name = excluded.name, profile_name = excluded.profile_name`,
    [a.id, a.platform, a.name, a.profile_name, canalPorDefecto(a.platform, canales)]);
  }
  // Cuentas que ya no aparecen (desconectadas o pasadas a un perfil de cliente): dejan de leerse.
  await q('update social_accounts set leer = false where not (id = any($1::text[]))', [lista.map((a) => a.id)]);
}

// Prueba la clave: qué perfiles ve, qué cuentas hay conectadas y si el plan incluye estadísticas.
export async function testZernio() {
  const cfg = await zernioConfig();
  const c = await cuentas(cfg);
  await guardarCuentas(c.nuestras);
  let estadisticas = null;
  try { await call(cfg, '/analytics?limit=1'); estadisticas = true; }
  catch (e) { if (e.zstatus === 402) estadisticas = false; else throw e; }
  const last_test = {
    at: new Date().toISOString(),
    perfiles: c.perfiles,
    perfiles_de_clientes: c.perfiles.filter(esCliente).length,
    cuentas: c.nuestras.map((a) => ({ plataforma: PLATAFORMAS[a.platform], nombre: a.name })),
    cuentas_de_clientes: c.de_clientes,
    estadisticas,
  };
  await setValue({ last_test });
  return last_test;
}

// Clave para emparejar una publicación con una pieza por su enlace (YouTube: id del vídeo; LinkedIn: número de la
// actividad; Instagram: código de /p/ o /reel/; el resto, el enlace sin parámetros).
export function postKey(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  let m = s.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/); if (m) return `yt:${m[1]}`;
  m = s.match(/(?:activity|share|ugcPost)[:-](\d{15,})/i) || s.match(/-(\d{19})-/); if (m) return `li:${m[1]}`;
  m = s.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i); if (m) return `ig:${m[1]}`;
  try { const u = new URL(s); return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase(); } catch { return null; }
}

export async function syncZernio() {
  const cfg = await zernioConfig();
  if (!cfg.has_token) throw Object.assign(new Error('Zernio no está conectado'), { status: 409 });
  try {
    const c = await cuentas(cfg);
    await guardarCuentas(c.nuestras);
    const leer = (await q('select id, platform, channel from social_accounts where leer')).rows;
    const res = { cuentas: leer.length, publicaciones: 0, piezas: 0 };
    const desde = isoDay(Date.now() - 365 * DAY);

    for (const a of leer) {
      // Seguidores: el último año, día a día.
      const f = await call(cfg, `/accounts/follower-stats?accountIds=${encodeURIComponent(a.id)}&fromDate=${desde}&granularity=daily`).catch((e) => { if (e.zstatus === 402) throw e; return {}; });
      const serie = (f.stats?.[a.id] || []).filter((x) => x.date && Number.isFinite(Number(x.followers)));
      for (const x of serie) {
        await q(`insert into social_followers (account_id, on_date, followers) values ($1, $2, $3)
                 on conflict (account_id, on_date) do update set followers = excluded.followers`, [a.id, String(x.date).slice(0, 10), Number(x.followers)]);
      }
      const ahora = f.accounts?.[0]?.currentFollowers ?? serie.at(-1)?.followers ?? null;
      // Si la red no da histórico (LinkedIn, YouTube), se guarda al menos la cifra de hoy para ir haciendo la serie.
      if (ahora != null) {
        await q(`insert into social_followers (account_id, on_date, followers) values ($1, current_date, $2)
                 on conflict (account_id, on_date) do update set followers = excluded.followers`, [a.id, Number(ahora)]);
      }
      const hace30 = [...serie].reverse().find((x) => String(x.date).slice(0, 10) <= isoDay(Date.now() - 30 * DAY));
      await q('update social_accounts set followers = $2, followers_growth = $3, synced_at = now() where id = $1',
        [a.id, ahora, ahora != null && hace30 ? Number(ahora) - Number(hace30.followers) : null]);

      // Publicaciones del último año, con sus métricas.
      for (let page = 1; page <= 10; page++) {
        const r = await call(cfg, `/analytics?accountId=${encodeURIComponent(a.id)}&fromDate=${desde}&limit=100&page=${page}`);
        const posts = r.posts || [];
        for (const p of posts) {
          const m = p.analytics || {};
          await q(`insert into social_posts (id, account_id, platform, published_at, url, content, impressions, reach, views, likes, comments, shares, saves, clicks, engagement_rate, updated_at)
                   values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now())
                   on conflict (id) do update set published_at = excluded.published_at, url = excluded.url, content = excluded.content,
                     impressions = excluded.impressions, reach = excluded.reach, views = excluded.views, likes = excluded.likes, comments = excluded.comments,
                     shares = excluded.shares, saves = excluded.saves, clicks = excluded.clicks, engagement_rate = excluded.engagement_rate, updated_at = now()`,
          [p._id, a.id, a.platform, p.publishedAt || null, p.platformPostUrl || null, (p.content || '').slice(0, 2000),
            m.impressions ?? null, m.reach ?? null, m.views ?? null, m.likes ?? null, m.comments ?? null, m.shares ?? null, m.saves ?? null, m.clicks ?? null, m.engagementRate ?? null]);
        }
        res.publicaciones += posts.length;
        const total = r.pagination?.total ?? 0;
        if (posts.length < 100 || page * 100 >= total) break;
      }
    }

    // Seguidores por canal de Contenidos (suma de las cuentas de ese canal), para la tabla «Por canal».
    await q("delete from channel_stats where source = 'zernio'");
    await q(`insert into channel_stats (channel, on_date, followers, source)
             select a.channel, f.on_date, sum(f.followers), 'zernio' from social_followers f join social_accounts a on a.id = f.account_id
             where a.leer and a.channel is not null and f.on_date > current_date - 400
             group by a.channel, f.on_date
             on conflict (channel, on_date) do update set followers = excluded.followers, source = 'zernio'`);

    // Lo programado en Zernio (solo cuentas de AVANIA que se leen) y el cruce con el calendario de Contenidos.
    res.programadas = await leerProgramadas(cfg, leer);
    Object.assign(res, await cruzarCalendario());
    res.piezas = await enlazarPiezas();
    await setValue({ last_sync: new Date().toISOString(), last_error: null, last_result: res });
    return res;
  } catch (e) {
    await setValue({ last_sync: new Date().toISOString(), last_error: e.message });
    throw e;
  }
}

const diaMadrid = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(ts));
const idEn = (v) => (v && typeof v === 'object' ? v._id || v.id : v);

async function leerProgramadas(cfg, leer) {
  const nuestras = new Map(leer.map((a) => [a.id, a]));
  const vistos = [];
  for (let page = 1; page <= 10; page++) {
    const r = await call(cfg, `/posts?status=scheduled&view=summary&limit=100&page=${page}`);
    const posts = r.posts || [];
    for (const p of posts) {
      for (const pl of p.platforms || []) {
        const acc = idEn(pl.accountId);
        if (!nuestras.has(acc)) continue;   // cuentas de clientes o que no se leen: ni se guardan
        const cuando = pl.scheduledFor || p.scheduledFor;
        if (!cuando) continue;
        const id = `${p._id}:${acc}`;
        vistos.push(id);
        await q(`insert into social_scheduled (id, account_id, platform, scheduled_for, title, content, synced_at) values ($1,$2,$3,$4,$5,$6, now())
                 on conflict (id) do update set scheduled_for = excluded.scheduled_for, title = excluded.title, content = excluded.content, synced_at = now()`,
        [id, acc, nuestras.get(acc).platform, cuando, p.title || null, String(p.content || '').slice(0, 2000)]);
      }
    }
    if (posts.length < 100) break;
  }
  await q('delete from social_scheduled where not (id = any($1::text[]))', [vistos]);
  return vistos.length;
}

const FORMATO_DE = { linkedin: 'Post LinkedIn', youtube: 'Vídeo largo', instagram: 'Reel' };
const ORDEN_ESTADOS = ['Idea', 'Aprobada', 'Guion', 'Grabado', 'Editado', 'Programado', 'Publicado', 'Revisado'];
const tituloDe = (t, texto, otro) => (String(t || '').trim() || String(texto || '').split('\n').map((x) => x.trim()).find(Boolean) || otro).slice(0, 140);
const nota = (id, what) => q('insert into piece_log (piece_id, user_id, what) values ($1, null, $2)', [id, what]);
// Semana (lunes) de un día, para casar una publicación con la pieza de esa semana.
const lunes = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

// Cruza lo programado y lo publicado desde noviembre con las piezas:
// - programado: la pieza de ese canal ese día (o, si no, la única de ese formato esa semana) pasa a «Programado» con su fecha;
//   si no hay ninguna, se crea.
// - publicado sin pieza (desde el 1-nov, sin historias): la pieza de ese canal ese día sin enlace recibe el enlace y pasa a
//   «Publicado»; si no hay, se crea (en YouTube, como Short: los vídeos largos ya tienen su pieza).
export async function cruzarCalendario() {
  const res = { programadas_cruzadas: 0, piezas_creadas_redes: 0, publicadas_cruzadas: 0 };
  const prog = (await q(`select s.id, s.platform, s.scheduled_for, s.title, s.content, s.piece_id, a.channel from social_scheduled s
                         join social_accounts a on a.id = s.account_id where a.leer and a.channel is not null order by s.scheduled_for`)).rows;
  for (const s of prog) {
    const dia = diaMadrid(s.scheduled_for), formato = FORMATO_DE[s.platform];
    let pieza = s.piece_id && (await q('select id from pieces where id = $1 and not archived', [s.piece_id])).rows[0]?.id;
    if (!pieza) pieza = (await q(`select id from pieces where not archived and channel = $1 and publish_on = $2 and status not in ('Publicado','Revisado')
                                  and id not in (select piece_id from social_scheduled where piece_id is not null) order by (format = $3) desc limit 1`, [s.channel, dia, formato])).rows[0]?.id;
    if (!pieza) {
      const sem = (await q(`select id from pieces where not archived and channel = $1 and format = $2 and publish_on between $3::date and $3::date + 6
                            and status not in ('Programado','Publicado','Revisado') and id not in (select piece_id from social_scheduled where piece_id is not null)`, [s.channel, formato, lunes(dia)])).rows;
      if (sem.length === 1) pieza = sem[0].id;
    }
    if (!pieza) {
      pieza = (await q(`insert into pieces (title, format, channel, status, publish_on, notion_pending) values ($1,$2,$3,'Programado',$4, true) returning id`,
        [tituloDe(s.title, s.content, `Programado en ${s.channel}`), formato, s.channel, dia])).rows[0].id;
      await nota(pieza, `Creada desde Zernio: está programada en ${s.channel} para el ${dia}.`);
      res.piezas_creadas_redes++;
    } else {
      const p = (await q('select status, publish_on::text as publish_on from pieces where id = $1', [pieza])).rows[0];
      if (ORDEN_ESTADOS.indexOf(p.status) < ORDEN_ESTADOS.indexOf('Programado') || p.publish_on !== dia) {
        const st = ORDEN_ESTADOS.indexOf(p.status) < ORDEN_ESTADOS.indexOf('Programado') ? 'Programado' : p.status;
        await q(`update pieces set status = $2, publish_on = $3, my_task = case when $2 = 'Programado' then null else my_task end, task_on = case when $2 = 'Programado' then null else task_on end,
                 updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1`, [pieza, st, dia]);
        await nota(pieza, `Zernio: programada en ${s.channel} para el ${dia}${p.publish_on && p.publish_on !== dia ? ` (estaba para el ${p.publish_on})` : ''}${st !== p.status ? `; pasa de «${p.status}» a «Programado»` : ''}.`);
        res.programadas_cruzadas++;
      }
    }
    await q('update social_scheduled set piece_id = $2 where id = $1', [s.id, pieza]);
  }

  const urls = new Set((await q("select published_url from pieces where not archived and published_url is not null and published_url <> ''")).rows.map((r) => postKey(r.published_url)));
  const pubs = (await q(`select p.id, p.platform, p.published_at, p.url, p.content, a.channel from social_posts p join social_accounts a on a.id = p.account_id
                         where a.leer and a.channel is not null and p.published_at >= '2026-11-01' and p.url is not null and p.url !~ '/stories/' order by p.published_at`)).rows;
  for (const x of pubs) {
    if (urls.has(postKey(x.url))) continue;
    const dia = diaMadrid(x.published_at);
    const formato = x.platform === 'youtube' ? 'Short' : FORMATO_DE[x.platform];
    let pieza = (await q(`select id, status from pieces where not archived and channel = $1 and publish_on = $2 and (published_url is null or published_url = '')
                          and format = $3 limit 1`, [x.channel, dia, formato])).rows[0];
    if (pieza) {
      await q(`update pieces set published_url = $2, status = case when status in ('Publicado','Revisado') then status else 'Publicado' end, my_task = null, task_on = null,
               updated_at = now(), notion_pending = (notion_id is not null) or notion_pending where id = $1`, [pieza.id, x.url]);
      await nota(pieza.id, `Zernio: publicada el ${dia} (${x.url}).`);
      res.publicadas_cruzadas++;
    } else {
      const madre = x.platform === 'youtube' ? (await q(`select id from pieces where not archived and format = 'Vídeo largo' and channel = $1 and publish_on <= $2
                                                         order by publish_on desc limit 1`, [x.channel, dia])).rows[0]?.id || null : null;
      const id = (await q(`insert into pieces (title, format, channel, status, publish_on, published_url, parent_id, notion_pending) values ($1,$2,$3,'Publicado',$4,$5,$6, true) returning id`,
        [tituloDe(null, x.content, `${formato} del ${dia}`), formato, x.channel, dia, x.url, madre])).rows[0].id;
      await nota(id, `Creada desde Zernio: publicada en ${x.channel} el ${dia}.`);
      res.piezas_creadas_redes++;
    }
    urls.add(postKey(x.url));
  }
  return res;
}

// Empareja publicaciones y piezas por el enlace y pasa las métricas a la pieza (contactos y retención no se tocan).
async function enlazarPiezas() {
  const piezas = (await q("select id, published_url from pieces where not archived and published_url is not null and published_url <> ''")).rows;
  const porClave = new Map(piezas.map((p) => [postKey(p.published_url), p.id]).filter(([k]) => k));
  const posts = (await q('select p.id, p.url, p.platform from social_posts p join social_accounts a on a.id = p.account_id where a.leer and p.url is not null')).rows;
  let n = 0;
  for (const p of posts) {
    const pieza = porClave.get(postKey(p.url)) || null;
    await q('update social_posts set piece_id = $2 where id = $1', [p.id, pieza]);
    if (!pieza) continue;
    const r = await q(`update pieces x set impressions = s.impressions, views = coalesce(s.views, x.views), reactions = s.likes, comments = s.comments,
                         shares = s.shares, clicks = s.clicks, stats_at = now(), stats_source = s.platform,
                         notion_pending = case when x.notion_id is not null and x.views is distinct from coalesce(s.views, x.views) then true else x.notion_pending end
                       from social_posts s where s.id = $1 and x.id = $2 returning x.id`, [p.id, pieza]);
    n += r.rowCount;
  }
  return n;
}

// Para Estadísticas: cuentas con sus cifras y las publicaciones del periodo.
export async function resumenRedes(desde) {
  const cuentasRows = (await q(`select id, platform, name, profile_name, channel, followers, followers_growth, synced_at from social_accounts where leer order by platform, name`)).rows;
  const posts = (await q(`select p.id, p.account_id, p.platform, p.published_at, p.url, left(p.content, 160) as content, p.impressions, p.reach, p.views, p.likes,
                            p.comments, p.shares, p.saves, p.clicks, p.engagement_rate, p.piece_id, x.title as piece_title
                          from social_posts p join social_accounts a on a.id = p.account_id and a.leer left join pieces x on x.id = p.piece_id
                          where p.published_at >= $1 order by p.published_at desc`, [desde])).rows;
  const seguidores = (await q(`select f.account_id, f.on_date, f.followers from social_followers f join social_accounts a on a.id = f.account_id and a.leer
                               where f.on_date >= $1 order by f.on_date`, [desde])).rows;
  return { cuentas: cuentasRows, posts, seguidores };
}

export async function listaCuentas() {
  return (await q('select id, platform, name, profile_name, leer, channel, followers, synced_at from social_accounts order by platform, name')).rows;
}
export async function cambiarCuenta(id, { leer, channel }) {
  const { canales } = await optionsOf();
  const cur = (await q('select id from social_accounts where id = $1', [id])).rows[0];
  if (!cur) throw Object.assign(new Error('Cuenta no encontrada'), { status: 404 });
  if (leer !== undefined) await q('update social_accounts set leer = $2 where id = $1', [id, Boolean(leer)]);
  if (channel !== undefined) {
    const c = channel ? canales.find((x) => x.toLowerCase() === String(channel).toLowerCase()) : null;
    if (channel && !c) throw Object.assign(new Error('Canal no válido'), { status: 400 });
    await q('update social_accounts set channel = $2 where id = $1', [id, c]);
  }
}
