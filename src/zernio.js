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

    res.piezas = await enlazarPiezas();
    await setValue({ last_sync: new Date().toISOString(), last_error: null, last_result: res });
    return res;
  } catch (e) {
    await setValue({ last_sync: new Date().toISOString(), last_error: e.message });
    throw e;
  }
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
