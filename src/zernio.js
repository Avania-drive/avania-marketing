// Enlace con Zernio para las estadísticas de LinkedIn, YouTube e Instagram.
// - La clave (sk_…) se pega en Ajustes → Zernio y se guarda cifrada en la tabla settings (nunca en el .env).
// - Debe ser una clave limitada al perfil «Avania Marketing» y de solo lectura: este panel solo lee estadísticas.
//   Si la clave ve más de un perfil (por ejemplo, los de los clientes de Avania Setex), se avisa en Ajustes.
import { q } from './db.js';
import { encryptSecret, decryptSecret } from './crypto.js';

const API = 'https://zernio.com/api/v1';
const KEY = 'zernio';
export const PLATAFORMAS = { linkedin: 'LinkedIn', youtube: 'YouTube', instagram: 'Instagram' };

export async function zernioConfig() {
  const r = (await q('select value, secret from settings where key = $1', [KEY])).rows[0];
  const value = r?.value || {};
  return { has_token: Boolean(r?.secret), last_test: value.last_test || null, _secret: r?.secret || null };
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
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${decryptSecret(cfg._secret)}` }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Zernio no acepta esa clave. Revisa que esté bien copiada y que no la hayas borrado en Zernio.'), { status: 400, zstatus: r.status });
  if (!r.ok) throw Object.assign(new Error(`Zernio respondió ${r.status}: ${j.error || j.message || 'error'}`), { status: 502, zstatus: r.status });
  return j;
}

// Prueba la clave: qué perfiles ve, qué cuentas hay conectadas y si el plan incluye estadísticas.
export async function testZernio() {
  const cfg = await zernioConfig();
  const { profiles = [] } = await call(cfg, '/profiles');
  const { accounts = [] } = await call(cfg, '/accounts');
  const cuentas = accounts
    .filter((a) => PLATAFORMAS[a.platform] && a.isActive !== false)
    .map((a) => ({ plataforma: PLATAFORMAS[a.platform], nombre: a.displayName || a.username || 'Sin nombre' }));
  let estadisticas = null;
  try { await call(cfg, '/analytics?limit=1'); estadisticas = true; }
  catch (e) { if (e.zstatus === 402) estadisticas = false; else throw e; }
  const last_test = {
    at: new Date().toISOString(),
    perfiles: profiles.map((p) => p.name).filter(Boolean),
    cuentas,
    estadisticas,
  };
  await setValue({ last_test });
  return last_test;
}

export { call as zernioCall };
