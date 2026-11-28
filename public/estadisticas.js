// Estadísticas. Arriba, periodo y canal; debajo, un resumen y tres pestañas:
// - Por canal: una fila por canal (seguidores, publicaciones, alcance, interacciones, mejor publicación).
// - Publicaciones: lo que llega solo de las redes (Zernio), ordenable.
// - Piezas: las piezas de Contenidos publicadas, para anotar a mano lo que no llega solo (contactos, retención…).
import { el, api, toast, openModal, today, fmtDay } from './ui.js';

const PUBLISHED = ['Publicado', 'Revisado'];
const NUM = new Intl.NumberFormat('es-ES');
const n = (v) => (v == null || v === '' ? '—' : NUM.format(Math.round(Number(v) * 10) / 10));
const pct = (a, b) => (b ? `${NUM.format(Math.round((a / b) * 1000) / 10)} %` : '—');
const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const PERIODS = [['30', '30 días'], ['90', '90 días'], ['anio', 'Este año'], ['todo', 'Todo']];
const PLAT = { linkedin: 'LinkedIn', youtube: 'YouTube', instagram: 'Instagram' };
const SIN_CANAL = 'Sin canal';

// Publicación de redes: interacciones (reacciones + comentarios + compartidos) y alcance (impresiones o, si la red no las da, vistas).
const interPost = (p) => (Number(p.likes) || 0) + (Number(p.comments) || 0) + (Number(p.shares) || 0);
const alcance = (p) => Number(p.impressions) || Number(p.views) || 0;
// Pieza: la cifra anotada o, si no hay, reacciones + comentarios + compartidos.
const interPieza = (p) => (p.interactions != null ? Number(p.interactions) : (p.reactions != null || p.comments != null || p.shares != null) ? (Number(p.reactions) || 0) + (Number(p.comments) || 0) + (Number(p.shares) || 0) : null);
const hasData = (p) => ['impressions', 'views', 'reactions', 'comments', 'shares', 'clicks', 'contacts', 'interactions'].some((k) => p[k] != null);

let piezas = [], meta = null, seguidores = [], redes = null, root = null;
const st = { periodo: '90', canal: '', vista: 'canales', formato: '', ordenPub: 'inter', descPub: true, ordenPz: 'publish_on', descPz: true, todasPub: false };
try { const saved = JSON.parse(localStorage.getItem('mk-estadisticas2') || '{}'); Object.assign(st, saved, { todasPub: false }); } catch { /* sin preferencias */ }
const save = () => { try { localStorage.setItem('mk-estadisticas2', JSON.stringify(st)); } catch { /* sin almacenamiento */ } };
const set = (patch) => { Object.assign(st, patch); save(); draw(); };

export async function render() {
  await load();
  root = el('div', { class: 'stats' });
  draw();
  return root;
}
async function load() {
  [meta, { piezas }, { seguidores }, redes] = await Promise.all([api('GET', '/api/contenidos/meta'), api('GET', '/api/contenidos/piezas'), api('GET', '/api/estadisticas/seguidores'), api('GET', '/api/estadisticas/redes')]);
}

function since() {
  const t = today();
  if (st.periodo === 'todo') return '0000';
  if (st.periodo === 'anio') return `${t.slice(0, 4)}-01-01`;
  const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() - Number(st.periodo)); return d.toISOString().slice(0, 10);
}
const cuenta = (id) => redes.cuentas.find((a) => a.id === id);
const canalDe = (p) => cuenta(p.account_id)?.channel || SIN_CANAL;
const day = (iso) => String(iso || '').slice(0, 10);

// Canales que tienen algo que enseñar: los de las cuentas de redes, los de piezas publicadas y los que tienen seguidores anotados.
function canalesConDatos() {
  const usados = new Set([
    ...redes.cuentas.map((a) => a.channel || SIN_CANAL),
    ...piezas.filter((p) => PUBLISHED.includes(p.status)).map((p) => p.channel).filter(Boolean),
    ...seguidores.map((s) => s.channel),
  ]);
  return [...meta.canales, SIN_CANAL].filter((c) => usados.has(c));
}

// Datos del periodo y del canal elegidos.
function datos() {
  const d0 = since(), hoy = today();
  const enCanal = (c) => !st.canal || c === st.canal;
  const posts = redes.posts.filter((p) => day(p.published_at) >= d0 && enCanal(canalDe(p)));
  const pzs = piezas.filter((p) => PUBLISHED.includes(p.status) && p.publish_on && p.publish_on >= d0 && p.publish_on <= hoy && enCanal(p.channel));
  return { posts, pzs };
}

// Seguidores de un canal: los de sus cuentas de redes o, si no tiene, el último dato anotado a mano. Con la variación en el periodo.
function seguidoresCanal(c) {
  const serie = seguidores.filter((s) => s.channel === c);
  if (!serie.length) return null;
  const last = serie.at(-1);
  const d0 = since();
  const first = serie.find((s) => s.on_date >= d0) || serie[0];
  return { ahora: Number(last.followers), cambio: first !== last ? Number(last.followers) - Number(first.followers) : null, desde: first.on_date, fecha: last.on_date, last };
}

function draw() {
  const canales = canalesConDatos();
  if (st.canal && !canales.includes(st.canal)) st.canal = '';
  const { posts, pzs } = datos();
  const cuerpo = st.vista === 'canales' ? [porCanal(canales), mejores(posts)] : st.vista === 'pubs' ? [publicaciones(posts)] : [porPieza(pzs)];
  root.replaceChildren(head(), filtros(canales), resumen(posts, pzs, canales), pestañas(posts, pzs), ...cuerpo.filter(Boolean));
}

// ───────── Colores: verde lo mejor, rojo lo peor (por columna, según el puesto de cada valor) ─────────
// Devuelve una función valor → atributos de la celda. Con menos de 3 valores distintos no colorea.
function heat(values) {
  const nums = values.filter((v) => v != null && Number.isFinite(Number(v))).map(Number).sort((a, b) => a - b);
  if (nums.length < 3 || nums[0] === nums.at(-1)) return () => ({});
  const rank = (v) => { let lo = 0, hi = 0; for (const x of nums) { if (x < v) lo++; if (x <= v) hi++; } return ((lo + hi - 1) / 2) / (nums.length - 1); };
  return (v) => (v == null || !Number.isFinite(Number(v)) ? {} : { class: 'heat', style: `--h:${Math.round(4 + rank(Number(v)) * 136)}` });
}
const cell = (attrs, cls, ...kids) => el('td', { ...attrs, class: [cls, attrs.class].filter(Boolean).join(' ') }, ...kids);
// Ficha para el móvil: título, subtítulo, cifras (con su color) y, si hace falta, un botón.
const mcard = (title, sub, metrics, extra = '') => el('div', { class: 'mcard' },
  el('div', { class: 'mt' }, title), sub ? el('div', { class: 'muted small' }, sub) : '',
  el('div', { class: 'mm' }, metrics.map(([lbl, val, attrs = {}]) => el('div', { ...attrs, class: ['mmi', attrs.class].filter(Boolean).join(' ') }, el('span', {}, lbl), el('b', {}, val)))), extra);
const leyenda = () => el('div', { class: 'heatlegend muted' }, 'Peor', el('span', { class: 'heatbar' }), 'Mejor del periodo');

// ───────── Cabecera y filtros ─────────
const agoText = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60e3); return m < 2 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `el ${new Date(iso).toLocaleDateString('es-ES')}`; };
function head() {
  const z = redes.zernio;
  const estado = el('span', { class: 'muted sync', role: 'status' }, !z.has_token ? 'Redes sin conectar' : z.last_sync ? `Redes actualizadas ${agoText(z.last_sync)}${z.last_error ? ` · falló: ${z.last_error}` : ''}` : 'Redes sin datos todavía');
  const traer = z.has_token ? el('button', { type: 'button', class: 'btn ghost small', onclick: async () => {
    traer.disabled = true; estado.textContent = 'Trayendo de Zernio… (puede tardar un minuto)';
    try { const { resultado: r } = await api('POST', '/api/estadisticas/redes/sincronizar'); await load(); toast(`${r.publicaciones} publicaciones de ${r.cuentas} cuentas${r.piezas ? ` · ${r.piezas} piezas actualizadas` : ''}`); draw(); }
    catch (er) { estado.textContent = er.message; traer.disabled = false; }
  } }, 'Actualizar') : '';
  return el('div', { class: 'pagehead' },
    el('div', { class: 'grow' }, el('h1', {}, 'Estadísticas'), el('p', { class: 'muted sub' }, 'Cómo van las redes y lo publicado, por canal.')),
    el('div', { class: 'row nowrap synchead' }, estado, traer));
}

function filtros(canales) {
  const periodo = el('div', { class: 'seg', role: 'group', 'aria-label': 'Periodo' },
    PERIODS.map(([k, t]) => el('button', { type: 'button', class: st.periodo === k ? 'on' : '', 'aria-pressed': st.periodo === k, onclick: () => set({ periodo: k, todasPub: false }) }, t)));
  const chip = (c, t) => el('button', { type: 'button', class: `chip canalchip${st.canal === c ? ' on' : ''}`, 'aria-pressed': st.canal === c, onclick: () => set({ canal: c, todasPub: false }) }, t);
  return el('div', { class: 'statfilters' }, periodo,
    el('div', { class: 'chips', role: 'group', 'aria-label': 'Canal' }, chip('', 'Todos los canales'), canales.map((c) => chip(c, c))));
}

// ───────── Resumen ─────────
function resumen(posts, pzs, canales) {
  const tile = (label, value, det) => el('div', { class: 'tile' }, el('div', { class: 'lbl' }, label), el('div', { class: 'val' }, value), det ? el('div', { class: 'det' }, det) : '');
  const segs = (st.canal ? [st.canal] : canales).map(seguidoresCanal).filter(Boolean);
  const total = segs.reduce((s, x) => s + x.ahora, 0);
  const cambio = segs.filter((x) => x.cambio != null).reduce((s, x) => s + x.cambio, 0);
  const conCambio = segs.some((x) => x.cambio != null);
  const alc = posts.reduce((s, p) => s + alcance(p), 0), inter = posts.reduce((s, p) => s + interPost(p), 0);
  const contactos = sum(pzs, 'contacts');
  return el('div', { class: 'tiles' },
    tile('Seguidores', segs.length ? n(total) : '—', conCambio ? el('span', { class: `delta ${cambio >= 0 ? 'up' : 'down'}` }, `${cambio >= 0 ? '+' : ''}${n(cambio)} en el periodo`) : el('span', { class: 'muted' }, 'Sin variación todavía')),
    tile('Publicaciones', n(posts.length), el('span', { class: 'muted' }, `${pzs.length} ${pzs.length === 1 ? 'pieza' : 'piezas'} de Contenidos`)),
    tile('Impresiones / vistas', n(alc), el('span', { class: 'muted' }, posts.length ? `${n(alc / posts.length)} de media` : '')),
    tile('Interacciones', n(inter), el('span', { class: 'muted' }, alc ? `${pct(inter, alc)} del alcance` : '')),
    tile('Contactos', pzs.some((p) => p.contacts != null) ? n(contactos) : '—', el('span', { class: 'muted' }, 'Anotados en las piezas')));
}

function pestañas(posts, pzs) {
  const tabs = [['canales', 'Resumen'], ['pubs', `Publicaciones (${posts.length})`], ['piezas', `Piezas (${pzs.length})`]];
  return el('div', { class: 'seg stattabs', role: 'tablist', 'aria-label': 'Qué ver' },
    tabs.map(([k, t]) => el('button', { type: 'button', role: 'tab', class: st.vista === k ? 'on' : '', 'aria-selected': st.vista === k, onclick: () => set({ vista: k }) }, t)));
}

// ───────── Por canal ─────────
function porCanal(canales) {
  const d0 = since();
  const filas = (st.canal ? [st.canal] : canales).map((c) => {
    const ps = redes.posts.filter((p) => canalDe(p) === c && day(p.published_at) >= d0);
    const pzs = piezas.filter((p) => p.channel === c && PUBLISHED.includes(p.status) && p.publish_on && p.publish_on >= d0 && p.publish_on <= today());
    const cuentas = redes.cuentas.filter((a) => (a.channel || SIN_CANAL) === c);
    const best = [...ps].sort((x, y) => interPost(y) - interPost(x) || alcance(y) - alcance(x))[0];
    const alc = ps.reduce((s, p) => s + alcance(p), 0), inter = ps.reduce((s, p) => s + interPost(p), 0);
    return { c, ps, pzs, cuentas, best, alc, inter, seg: seguidoresCanal(c) };
  });
  const max = Math.max(1, ...filas.map((f) => f.alc));
  const hTasa = heat(filas.map((f) => (f.alc ? f.inter / f.alc : null))), hInter = heat(filas.map((f) => (f.ps.length ? f.inter : null)));
  const fichas = el('div', { class: 'mcards' }, filas.map((f) => mcard(
    el('button', { type: 'button', class: 'linkbtn', onclick: () => set({ canal: f.c, vista: 'pubs' }) }, el('b', {}, f.c)),
    f.cuentas.length ? f.cuentas.map((a) => `${PLAT[a.platform] || a.platform} · ${a.name}`).join(' / ') : 'Sin cuenta conectada',
    [['Seguidores', f.seg ? `${n(f.seg.ahora)}${f.seg.cambio ? ` (${f.seg.cambio > 0 ? '+' : ''}${n(f.seg.cambio)})` : ''}` : '—'],
      ['Publicaciones', f.ps.length ? n(f.ps.length) : f.pzs.length ? `${n(f.pzs.length)} ${f.pzs.length === 1 ? 'pieza' : 'piezas'}` : '—'],
      ['Impr. / vistas', f.alc ? n(f.alc) : '—'],
      ['Interacciones', f.ps.length ? n(f.inter) : '—', hInter(f.ps.length ? f.inter : null)],
      ['Tasa', f.alc ? pct(f.inter, f.alc) : '—', hTasa(f.alc ? f.inter / f.alc : null)]],
    f.best && (interPost(f.best) || alcance(f.best)) ? el('div', { class: 'small mbest' }, 'Mejor: ', postLink(f.best, 70)) : !f.cuentas.length && f.c !== SIN_CANAL ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => followersModal(f.c, f.seg?.last) }, 'Anotar seguidores') : '')));
  return el('section', { class: 'card statcard' }, fichas,
    el('div', { class: 'tablewrap hide-m' }, el('table', { class: 'stat canales' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Canal'), el('th', { class: 'num' }, 'Seguidores'), el('th', { class: 'num' }, 'Publicaciones'), el('th', { class: 'barcol' }, 'Impresiones / vistas'), el('th', { class: 'num' }, 'Interacciones'), el('th', { class: 'num' }, 'Tasa'), el('th', {}, 'Mejor publicación'), el('th', {}, ''))),
      el('tbody', {}, filas.map((f) => el('tr', {},
        el('td', {}, el('button', { type: 'button', class: 'linkbtn', title: 'Ver solo este canal', onclick: () => set({ canal: f.c, vista: 'pubs' }) }, el('b', {}, f.c)),
          el('div', { class: 'muted small' }, f.cuentas.length ? f.cuentas.map((a) => `${PLAT[a.platform] || a.platform} · ${a.name}`).join(' / ') : 'Sin cuenta conectada')),
        el('td', { class: 'num' }, f.seg ? [n(f.seg.ahora), f.seg.cambio != null ? el('div', { class: `delta ${f.seg.cambio >= 0 ? 'up' : 'down'}` }, `${f.seg.cambio >= 0 ? '+' : ''}${n(f.seg.cambio)}`) : el('div', { class: 'delta muted' }, fmtDay(f.seg.fecha))] : '—'),
        el('td', { class: 'num' }, f.ps.length ? n(f.ps.length) : f.pzs.length ? el('span', { title: 'Piezas de Contenidos publicadas (sin datos de la red)' }, `${n(f.pzs.length)} ${f.pzs.length === 1 ? 'pieza' : 'piezas'}`) : '—'),
        el('td', { class: 'barcol' }, f.alc ? el('div', { class: 'hbar', title: `${f.c}: ${n(f.alc)}` }, el('i', { style: `width:${(f.alc / max) * 100}%` }), el('span', {}, n(f.alc))) : el('span', { class: 'muted' }, '—')),
        cell(hInter(f.ps.length ? f.inter : null), 'num', f.ps.length ? n(f.inter) : '—'),
        cell(hTasa(f.alc ? f.inter / f.alc : null), 'num', f.alc ? pct(f.inter, f.alc) : '—'),
        el('td', { class: 'bestcell' }, f.best && (interPost(f.best) || alcance(f.best)) ? [postLink(f.best, 60), el('div', { class: 'muted small' }, `${n(interPost(f.best))} interacciones · ${n(alcance(f.best))} ${f.best.impressions ? 'impresiones' : 'vistas'}`)] : el('span', { class: 'muted' }, '—')),
        el('td', {}, !f.cuentas.length && f.c !== SIN_CANAL ? el('button', { type: 'button', class: 'btn ghost small', title: 'Anotar seguidores a mano', onclick: () => followersModal(f.c, f.seg?.last) }, 'Anotar') : '')))))),
    nota());
}

const postText = (p, max) => { const t = (p.piece_title || p.content || `${PLAT[p.platform] || 'Publicación'} sin texto`).replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const postLink = (p, max) => (p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener', title: (p.content || '').slice(0, 300) }, postText(p, max)) : el('span', {}, postText(p, max)));

// ───────── Publicaciones ─────────
const PCOLS = [['fecha', 'Fecha', (p) => day(p.published_at)], ['texto', 'Publicación', null], ['canal', 'Canal', (p) => canalDe(p)], ['alcance', 'Impr. / vistas', alcance],
  ['likes', 'Reacc.', (p) => Number(p.likes) || 0], ['comments', 'Coment.', (p) => Number(p.comments) || 0], ['shares', 'Compart.', (p) => Number(p.shares) || 0], ['inter', 'Interacc.', interPost],
  ['tasa', 'Tasa', (p) => (alcance(p) ? interPost(p) / alcance(p) : -1)]];
const VISIBLES = 15;
function publicaciones(posts) {
  if (!redes.zernio.has_token) return el('section', { class: 'card statcard' }, el('p', { class: 'muted' }, 'Las redes no están conectadas. Un administrador puede conectar Zernio en Ajustes.'));
  const col = PCOLS.find(([k]) => k === st.ordenPub) || PCOLS[7];
  const dir = st.descPub ? -1 : 1;
  const sorted = [...posts].sort((a, b) => { const x = col[2](a), y = col[2](b); return (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * dir; });
  const shown = st.todasPub ? sorted : sorted.slice(0, VISIBLES);
  return el('section', { class: 'card statcard' },
    posts.length ? [
      leyenda(),
      ...bloquePublicaciones(shown, posts, true),
      sorted.length > VISIBLES ? el('div', { class: 'row morerow' }, el('button', { type: 'button', class: 'btn ghost small', onclick: () => set({ todasPub: !st.todasPub }) }, st.todasPub ? 'Ver menos' : `Ver las ${sorted.length}`)) : '',
    ] : el('p', { class: 'muted' }, 'No hay publicaciones en este periodo y canal.'),
    nota());
}

// Fichas (móvil) y tabla (escritorio) de publicaciones. Los colores comparan con todas las del periodo y canal elegidos.
function bloquePublicaciones(shown, posts, ordenable) {
  const th = ([k, t, f]) => el('th', { class: ['fecha', 'texto', 'canal'].includes(k) ? '' : 'num', 'aria-sort': ordenable && st.ordenPub === k ? (st.descPub ? 'descending' : 'ascending') : null },
    ordenable && f ? el('button', { type: 'button', class: 'sortbtn', onclick: () => set(st.ordenPub === k ? { descPub: !st.descPub } : { ordenPub: k, descPub: !['canal'].includes(k) }) }, t, st.ordenPub === k ? (st.descPub ? ' ↓' : ' ↑') : '') : t);
  const H = { alcance: heat(posts.map((p) => alcance(p) || null)), likes: heat(posts.map((p) => p.likes)), comments: heat(posts.map((p) => p.comments)), shares: heat(posts.map((p) => p.shares)),
    inter: heat(posts.map(interPost)), tasa: heat(posts.map((p) => (alcance(p) ? interPost(p) / alcance(p) : null))) };
  return [
      el('div', { class: 'mcards' }, shown.map((p) => mcard(postLink(p, 110), `${fmtDay(day(p.published_at))} · ${PLAT[p.platform] || p.platform}${canalDe(p) !== PLAT[p.platform] ? ` · ${canalDe(p)}` : ''}${p.piece_title ? ' · enlazada con una pieza' : ''}`,
        [['Impr. / vistas', n(alcance(p) || null), H.alcance(alcance(p) || null)], ['Interacciones', n(interPost(p)), H.inter(interPost(p))], ['Tasa', alcance(p) ? pct(interPost(p), alcance(p)) : '—', H.tasa(alcance(p) ? interPost(p) / alcance(p) : null)],
          ['Reacciones', n(p.likes), H.likes(p.likes)], ['Comentarios', n(p.comments), H.comments(p.comments)], ['Compartidos', n(p.shares), H.shares(p.shares)]]))),
      el('div', { class: 'tablewrap hide-m' }, el('table', { class: 'stat pubs' },
        el('thead', {}, el('tr', {}, PCOLS.map(th))),
        el('tbody', {}, shown.map((p) => el('tr', {},
          el('td', { class: 'nowrap' }, fmtDay(day(p.published_at))),
          el('td', { class: 'ptitle' }, postLink(p, 90), p.piece_title ? el('span', { class: 'pill linked', title: 'Enlazada con una pieza de Contenidos' }, 'Pieza') : ''),
          el('td', { class: 'nowrap' }, el('span', { class: `pill plat ${p.platform}` }, PLAT[p.platform] || p.platform), canalDe(p) !== PLAT[p.platform] ? [' ', el('span', { class: 'muted small' }, canalDe(p))] : ''),
          cell(H.alcance(alcance(p) || null), 'num', n(alcance(p) || null)),
          ['likes', 'comments', 'shares'].map((k) => cell(H[k](p[k]), 'num', n(p[k]))),
          cell(H.inter(interPost(p)), 'num', el('b', {}, n(interPost(p)))),
          cell(H.tasa(alcance(p) ? interPost(p) / alcance(p) : null), 'num', alcance(p) ? pct(interPost(p), alcance(p)) : '—'))))))];
}

// Resumen: las 5 publicaciones con más interacción del periodo (a igualdad, más alcance).
const MEJORES = 5;
function mejores(posts) {
  if (!redes.zernio.has_token || !posts.length) return '';
  const top = [...posts].sort((x, y) => interPost(y) - interPost(x) || alcance(y) - alcance(x)).slice(0, MEJORES);
  return el('section', { class: 'card statcard' },
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Mejores publicaciones'), leyenda()),
    el('p', { class: 'muted small', style: 'margin:2px 0 0' }, `Las ${top.length} con más interacción ${st.canal ? `en ${st.canal}` : 'de todos los canales'} en el periodo. Los colores las comparan con las ${posts.length} publicaciones del periodo.`),
    ...bloquePublicaciones(top, posts, false),
    posts.length > MEJORES ? el('div', { class: 'row morerow' }, el('button', { type: 'button', class: 'btn ghost small', onclick: () => set({ vista: 'pubs', ordenPub: 'inter', descPub: true }) }, `Ver las ${posts.length} publicaciones`)) : '');
}

// ───────── Piezas de Contenidos ─────────
const COLS = [['publish_on', 'Fecha'], ['title', 'Pieza'], ['channel', 'Canal'], ['impressions', 'Impr.'], ['views', 'Vistas'], ['inter', 'Interacc.'], ['clicks', 'Clics'], ['contacts', 'Contactos'], ['retention', 'Retención'], ['result', 'Resultado']];
function porPieza(pzsAll) {
  const pzs = pzsAll.filter((p) => !st.formato || p.format === st.formato);
  const k = st.ordenPz, dir = st.descPz ? -1 : 1;
  const val = (p) => (k === 'inter' ? interPieza(p) : p[k]);
  const sorted = [...pzs].sort((a, b) => {
    const x = val(a), y = val(b);
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    return (['publish_on', 'title', 'channel', 'result'].includes(k) ? String(x).localeCompare(String(y), 'es') : Number(x) - Number(y)) * dir;
  });
  const th = ([key, t]) => el('th', { class: ['title', 'channel', 'result', 'publish_on'].includes(key) ? '' : 'num', 'aria-sort': st.ordenPz === key ? (st.descPz ? 'descending' : 'ascending') : null },
    el('button', { type: 'button', class: 'sortbtn', onclick: () => set(st.ordenPz === key ? { descPz: !st.descPz } : { ordenPz: key, descPz: !['title', 'channel'].includes(key) }) }, t, st.ordenPz === key ? (st.descPz ? ' ↓' : ' ↑') : ''));
  const formatos = [...new Set(pzsAll.map((p) => p.format).filter(Boolean))];
  const H = Object.fromEntries(['impressions', 'views', 'clicks', 'contacts', 'retention'].map((k) => [k, heat(pzs.map((p) => p[k]))]));
  H.inter = heat(pzs.map(interPieza));
  return el('section', { class: 'card statcard' },
    el('div', { class: 'row' },
      el('p', { class: 'muted grow', style: 'margin:0' }, 'Las piezas cuyo «Enlace publicado» coincide con una publicación se rellenan solas. Lo demás (contactos, retención, resultado) se anota con «Anotar».'),
      formatos.length > 1 ? el('select', { 'aria-label': 'Formato', onchange: (e) => set({ formato: e.target.value }) }, el('option', { value: '' }, 'Todos los formatos'), formatos.map((f) => el('option', { value: f, selected: st.formato === f }, f))) : ''),
    pzs.length ? [pzs.filter(hasData).length >= 3 ? leyenda() : '',
      el('div', { class: 'mcards' }, sorted.map((p) => mcard(p.published_url ? el('a', { href: p.published_url, target: '_blank', rel: 'noopener' }, p.title) : p.title,
        `${fmtDay(p.publish_on)} · ${p.format || ''} · ${p.channel || ''}${p.result ? ` · ${p.result}` : ''}`,
        [['Impresiones', n(p.impressions), H.impressions(p.impressions)], ['Vistas', n(p.views), H.views(p.views)], ['Interacciones', n(interPieza(p)), H.inter(interPieza(p))],
          ['Clics', n(p.clicks), H.clicks(p.clicks)], ['Contactos', n(p.contacts), H.contacts(p.contacts)], ['Retención', p.retention != null ? `${n(p.retention * 100)} %` : '—', H.retention(p.retention)]],
        el('button', { type: 'button', class: 'btn ghost small', onclick: () => statsModal(p) }, 'Anotar')))),
      el('div', { class: 'tablewrap hide-m' }, el('table', { class: 'stat pieces' },
      el('thead', {}, el('tr', {}, COLS.map(th), el('th', {}, ''))),
      el('tbody', {}, sorted.map((p) => el('tr', { class: hasData(p) ? '' : 'nodata' },
        el('td', { class: 'nowrap' }, fmtDay(p.publish_on)),
        el('td', { class: 'ptitle' }, el('span', { class: 'fmt' }, p.format || ''), p.published_url ? el('a', { href: p.published_url, target: '_blank', rel: 'noopener' }, p.title) : p.title,
          p.stats_source && p.stats_source !== 'manual' ? el('span', { class: 'pill linked', title: `Datos de ${PLAT[p.stats_source] || p.stats_source}` }, 'Automático') : ''),
        el('td', { class: 'nowrap' }, p.channel || '—'),
        ['impressions', 'views'].map((m) => cell(H[m](p[m]), 'num', n(p[m]))),
        cell(H.inter(interPieza(p)), 'num', n(interPieza(p))),
        ['clicks', 'contacts'].map((m) => cell(H[m](p[m]), 'num', n(p[m]))),
        cell(H.retention(p.retention), 'num', p.retention != null ? `${n(p.retention * 100)} %` : '—'),
        el('td', {}, p.result ? el('span', { class: `pill ${p.result === 'Funcionó' ? '' : p.result === 'No funcionó' ? 'bad' : 'warn'}` }, p.result) : '—'),
        el('td', {}, el('button', { type: 'button', class: 'btn ghost small', onclick: () => statsModal(p) }, 'Anotar')))))))] : el('p', { class: 'muted' }, 'No hay piezas publicadas en este periodo y canal.'));
}

const nota = () => el('p', { class: 'muted hint statnote' }, 'Impresiones / vistas: impresiones si la red las da; si no (YouTube), vistas. Tasa = interacciones ÷ impresiones o vistas. LinkedIn personal solo da lo publicado desde Zernio.');

// ───────── Ventanas para anotar a mano ─────────
function followersModal(channel, last) {
  const date = el('input', { id: 'sg-date', type: 'date', value: today(), max: today() });
  const num = el('input', { id: 'sg-n', type: 'number', min: 0, step: 1, value: last?.followers ?? '', 'data-autofocus': '' });
  const err = el('div', { class: 'err', role: 'alert' });
  const card = el('form', { class: 'card', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    try { await api('POST', '/api/estadisticas/seguidores', { channel, on_date: date.value, followers: num.value }); ({ seguidores } = await api('GET', '/api/estadisticas/seguidores')); d.close(); draw(); toast('Seguidores anotados'); }
    catch (er) { err.textContent = er.message; }
  } }, el('h2', {}, `Seguidores · ${channel}`), el('label', { for: 'sg-n' }, 'Seguidores'), num, el('label', { for: 'sg-date' }, 'A fecha de'), date, err,
  el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'btn' }, 'Guardar')));
  const d = openModal(card, { label: `Seguidores de ${channel}` });
}

// ───────── Por pieza ─────────

function statsModal(p) {
  const F = [['impressions', 'Impresiones'], ['views', 'Vistas / reproducciones'], ['reactions', 'Reacciones'], ['comments', 'Comentarios'], ['shares', 'Compartidos'], ['clicks', 'Clics'], ['interactions', 'Interacciones (total)'], ['contacts', 'Contactos generados'], ['watch_minutes', 'Minutos vistos']];
  const inputs = {};
  const field = (k, t) => { const i = el('input', { id: `st-${k}`, type: 'number', min: 0, step: 'any', value: p[k] ?? '' }); inputs[k] = i; return el('div', { class: 'pf' }, el('label', { for: i.id }, t), i); };
  const ret = el('input', { id: 'st-ret', type: 'number', min: 0, max: 100, step: 0.1, value: p.retention != null ? Math.round(p.retention * 1000) / 10 : '' });
  const result = el('select', { id: 'st-res' }, el('option', { value: '' }, '—'), meta.resultados.map((r) => el('option', { value: r, selected: p.result === r }, r)));
  const notes = el('textarea', { id: 'st-notes', rows: 2 }); notes.value = p.result_notes || '';
  const err = el('div', { class: 'err', role: 'alert' });
  const card = el('form', { class: 'card piece', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const body = {};
    for (const [k, i] of Object.entries(inputs)) if (String(i.value) !== String(p[k] ?? '')) body[k] = i.value;
    const r = ret.value === '' ? null : Number(ret.value) / 100; if (String(r ?? '') !== String(p.retention ?? '')) body.retention = r;
    if ((result.value || null) !== (p.result || null)) body.result = result.value;
    if ((notes.value.trim() || null) !== (p.result_notes || null)) body.result_notes = notes.value;
    if (!Object.keys(body).length) { d.close(); return; }
    try { const x = await api('PATCH', `/api/contenidos/piezas/${p.id}`, body); Object.assign(p, x.pieza); d.close(); draw(); toast('Datos guardados'); }
    catch (er) { err.textContent = er.message; }
  } },
  el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Resultados de la pieza'), el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Cerrar', onclick: () => d.close() }, '✕')),
  el('p', { class: 'muted', style: 'margin:2px 0 0' }, `${p.title} · ${p.channel || ''} · ${fmtDay(p.publish_on)}`),
  p.stats_at ? el('p', { class: 'muted hint' }, `Últimos datos: ${new Date(p.stats_at).toLocaleDateString('es-ES')} (${p.stats_source === 'manual' ? 'a mano' : p.stats_source})`) : '',
  el('div', { class: 'pgrid three' }, F.map(([k, t]) => field(k, t)), el('div', { class: 'pf' }, el('label', { for: 'st-ret' }, 'Retención (%)'), ret), el('div', { class: 'pf' }, el('label', { for: 'st-res' }, 'Resultado'), result)),
  el('div', { class: 'pf', style: 'margin-top:10px' }, el('label', { for: 'st-notes' }, 'Notas de resultado'), notes),
  err, el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'btn' }, 'Guardar')));
  const d = openModal(card, { label: `Resultados de ${p.title}`, cls: 'wide-modal' });
}
