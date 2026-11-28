// Estadísticas: redes (automático desde Zernio), resultados por canal y por pieza (botón «Anotar» para lo que no llega solo).
import { el, api, toast, openModal, today, fmtDay } from './ui.js';

const PUBLISHED = ['Publicado', 'Revisado'];
const NUM = new Intl.NumberFormat('es-ES');
const n = (v) => (v == null || v === '' ? '—' : NUM.format(Math.round(Number(v) * 10) / 10));
const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
// Interacciones: la cifra anotada o, si no hay, reacciones + comentarios + compartidos.
const inter = (p) => (p.interactions != null ? Number(p.interactions) : (p.reactions != null || p.comments != null || p.shares != null) ? (Number(p.reactions) || 0) + (Number(p.comments) || 0) + (Number(p.shares) || 0) : null);
const hasData = (p) => ['impressions', 'views', 'reactions', 'comments', 'shares', 'clicks', 'contacts', 'interactions'].some((k) => p[k] != null);
const PERIODS = [['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['anio', 'Este año'], ['todo', 'Todo']];
const COMPARE = [['impressions', 'Impresiones'], ['views', 'Vistas'], ['inter', 'Interacciones'], ['contacts', 'Contactos']];

let piezas = [], meta = null, seguidores = [], redes = null, root = null;
const st = { periodo: 'todo', canal: '', formato: '', comparar: 'inter', orden: 'publish_on', desc: true };
try { Object.assign(st, JSON.parse(localStorage.getItem('mk-estadisticas') || '{}')); } catch { /* sin preferencias */ }
const save = () => { try { localStorage.setItem('mk-estadisticas', JSON.stringify(st)); } catch { /* sin almacenamiento */ } };

export async function render() {
  [meta, { piezas }, { seguidores }, redes] = await Promise.all([api('GET', '/api/contenidos/meta'), api('GET', '/api/contenidos/piezas'), api('GET', '/api/estadisticas/seguidores'), api('GET', '/api/estadisticas/redes')]);
  root = el('div', { class: 'stats' });
  draw();
  return root;
}

function since() {
  const t = today();
  if (st.periodo === 'todo') return '0000';
  if (st.periodo === 'anio') return `${t.slice(0, 4)}-01-01`;
  const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() - Number(st.periodo)); return d.toISOString().slice(0, 10);
}
const published = () => piezas.filter((p) => PUBLISHED.includes(p.status) && p.publish_on && p.publish_on >= since() && p.publish_on <= today()
  && (!st.canal || p.channel === st.canal) && (!st.formato || p.format === st.formato));

function draw() {
  const rows = published();
  const withData = rows.filter(hasData).length;
  const sel = (key, list, label) => el('select', { 'aria-label': label, onchange: (e) => { st[key] = e.target.value; save(); draw(); } },
    list.map(([v, t]) => el('option', { value: v, selected: st[key] === v }, t)));
  const filters = el('div', { class: 'filters' }, sel('periodo', PERIODS, 'Periodo'),
    sel('canal', [['', 'Todos los canales'], ...meta.canales.map((c) => [c, c])], 'Canal'),
    sel('formato', [['', 'Todos los formatos'], ...meta.formatos.map((f) => [f, f])], 'Formato'));
  const tile = (label, value, det) => el('div', { class: 'tile' }, el('div', { class: 'lbl' }, label), el('div', { class: 'val' }, value), det ? el('div', { class: 'det muted' }, det) : '');
  const interTotal = rows.reduce((s, p) => s + (inter(p) || 0), 0);
  const tiles = el('div', { class: 'tiles' },
    tile('Piezas publicadas', n(rows.length), `${withData} con datos anotados`),
    tile('Impresiones', n(sum(rows, 'impressions'))),
    tile('Vistas / reproducciones', n(sum(rows, 'views'))),
    tile('Interacciones', n(interTotal), sum(rows, 'impressions') ? `${n((interTotal / sum(rows, 'impressions')) * 100)} % de las impresiones` : ''),
    tile('Contactos generados', n(sum(rows, 'contacts'))));
  root.replaceChildren(
    el('div', { class: 'pagehead' }, el('div', { class: 'grow' }, el('h1', {}, 'Estadísticas'),
      el('p', { class: 'muted sub' }, 'Resultados de lo publicado, por canal y por pieza.'))),
    filters, redesSection(), tiles, channelTable(rows), pieceTable(rows));
}

// ───────── Redes (Zernio) ─────────
const PLAT = { linkedin: 'LinkedIn', youtube: 'YouTube', instagram: 'Instagram' };
const interPost = (p) => (Number(p.likes) || 0) + (Number(p.comments) || 0) + (Number(p.shares) || 0);
const agoText = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60e3); return m < 2 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `el ${new Date(iso).toLocaleDateString('es-ES')}`; };

function redesSection() {
  const z = redes.zernio;
  if (!z.has_token) return el('div', { class: 'intro' }, el('b', {}, 'Las redes aún no están conectadas.'), ' Un administrador puede conectar Zernio en Ajustes y LinkedIn, YouTube e Instagram se rellenarán solos. Mientras tanto, los datos se anotan a mano con «Anotar».');
  const d0 = since() === '0000' ? '' : since();
  const posts = redes.posts.filter((p) => !d0 || String(p.published_at).slice(0, 10) >= d0);
  const msg = el('span', { class: 'muted', role: 'status' }, z.last_sync ? `Datos de Zernio ${agoText(z.last_sync)}${z.last_error ? ` · falló: ${z.last_error}` : ''}` : 'Todavía no se han traído datos.');
  const traer = el('button', { type: 'button', class: 'btn ghost small', onclick: async () => {
    traer.disabled = true; msg.textContent = 'Trayendo de Zernio… (puede tardar un minuto)';
    try {
      const { resultado: r } = await api('POST', '/api/estadisticas/redes/sincronizar');
      [redes, { piezas }, { seguidores }] = await Promise.all([api('GET', '/api/estadisticas/redes'), api('GET', '/api/contenidos/piezas'), api('GET', '/api/estadisticas/seguidores')]);
      toast(`${r.publicaciones} publicaciones de ${r.cuentas} cuentas${r.piezas ? ` · ${r.piezas} piezas actualizadas` : ''}`); draw();
    } catch (er) { msg.textContent = er.message; traer.disabled = false; }
  } }, 'Traer de Zernio');
  const cards = redes.cuentas.map((a) => {
    const mine = posts.filter((p) => p.account_id === a.id);
    const best = [...mine].sort((x, y) => interPost(y) - interPost(x))[0];
    const yt = a.platform === 'youtube';
    const stat = (lbl, v) => el('div', {}, el('div', { class: 'lbl' }, lbl), el('div', { class: 'v' }, v));
    return el('div', { class: 'tile acct' },
      el('div', { class: 'row nowrap' }, el('span', { class: `pill plat ${a.platform}` }, PLAT[a.platform] || a.platform), el('b', { class: 'grow acctname', title: a.name }, a.name)),
      el('div', { class: 'acctnums' },
        stat('Seguidores', [n(a.followers), a.followers_growth != null ? el('span', { class: `delta ${a.followers_growth >= 0 ? 'up' : 'down'}` }, ` ${a.followers_growth >= 0 ? '+' : ''}${n(a.followers_growth)} en 30 días`) : '']),
        stat('Publicaciones', n(mine.length)),
        stat(yt ? 'Vistas' : 'Impresiones', n(sum(mine, yt ? 'views' : 'impressions'))),
        stat('Interacciones', n(mine.reduce((s, p) => s + interPost(p), 0)))),
      best && interPost(best) ? el('div', { class: 'best muted' }, 'Mejor: ', best.url ? el('a', { href: best.url, target: '_blank', rel: 'noopener' }, best.piece_title || (best.content || 'publicación').slice(0, 70)) : (best.content || '').slice(0, 70), ` · ${n(interPost(best))} interacciones`) : '');
  });
  const top = [...posts].sort((x, y) => interPost(y) - interPost(x) || (Number(y.impressions || y.views) || 0) - (Number(x.impressions || x.views) || 0)).slice(0, 10);
  const acct = Object.fromEntries(redes.cuentas.map((a) => [a.id, a]));
  return el('section', { class: 'card statcard redes' },
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Redes'), msg, traer),
    redes.cuentas.length ? el('div', { class: 'tiles accts' }, cards) : el('p', { class: 'muted' }, 'No hay cuentas que leer. Revisa Ajustes → Zernio.'),
    top.length ? [el('h3', {}, 'Publicaciones con más interacción en el periodo'),
      el('div', { class: 'tablewrap' }, el('table', { class: 'stat' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Fecha'), el('th', {}, 'Publicación'), el('th', {}, 'Cuenta'), el('th', { class: 'num' }, 'Impr.'), el('th', { class: 'num' }, 'Vistas'), el('th', { class: 'num' }, 'Reacc.'), el('th', { class: 'num' }, 'Coment.'), el('th', { class: 'num' }, 'Compart.'), el('th', { class: 'num' }, 'Clics'))),
        el('tbody', {}, top.map((p) => el('tr', {},
          el('td', { class: 'nowrap' }, fmtDay(String(p.published_at).slice(0, 10))),
          el('td', { class: 'ptitle' }, p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.piece_title || (p.content || 'Sin texto').slice(0, 90)) : (p.content || '').slice(0, 90), p.piece_title ? el('span', { class: 'pill linked', title: 'Enlazada con una pieza de Contenidos' }, 'Pieza') : ''),
          el('td', { class: 'nowrap' }, acct[p.account_id]?.name || ''),
          ['impressions', 'views', 'likes', 'comments', 'shares', 'clicks'].map((k) => el('td', { class: 'num' }, n(p[k]))))))))] : el('p', { class: 'muted' }, 'No hay publicaciones en este periodo.'),
    el('p', { class: 'muted hint' }, 'Se traen solos cada 6 horas. Si el «Enlace publicado» de una pieza coincide con una publicación, sus cifras pasan a la pieza. LinkedIn personal solo da las publicaciones hechas desde Zernio; YouTube da vistas, no impresiones.'));
}

// ───────── Por canal ─────────
function channelTable(rows) {
  const val = (list, k) => (k === 'inter' ? list.reduce((s, p) => s + (inter(p) || 0), 0) : sum(list, k));
  const channels = (st.canal ? [st.canal] : meta.canales).map((c) => {
    const list = rows.filter((p) => p.channel === c);
    const f = seguidores.filter((s) => s.channel === c);
    const last = f.at(-1), prev = f.length > 1 ? f.at(-2) : null;
    return { c, list, last, prev, cmp: val(list, st.comparar) };
  });
  const max = Math.max(1, ...channels.map((x) => x.cmp));
  const label = COMPARE.find(([k]) => k === st.comparar)[1];
  return el('section', { class: 'card statcard' },
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, 'Por canal'),
      el('label', { class: 'muted', for: 'cmp' }, 'Comparar por'), Object.assign(el('select', { id: 'cmp', onchange: (e) => { st.comparar = e.target.value; save(); draw(); } }, COMPARE.map(([k, t]) => el('option', { value: k, selected: st.comparar === k }, t))), {})),
    el('div', { class: 'tablewrap' }, el('table', { class: 'stat' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Canal'), el('th', { class: 'num' }, 'Piezas'), el('th', { class: 'barcol' }, label), el('th', { class: 'num' }, 'Impresiones'), el('th', { class: 'num' }, 'Vistas'), el('th', { class: 'num' }, 'Interacciones'), el('th', { class: 'num' }, 'Contactos'), el('th', { class: 'num' }, 'Seguidores'), el('th', {}, ''))),
      el('tbody', {}, channels.map((x) => el('tr', {},
        el('td', {}, el('b', {}, x.c)),
        el('td', { class: 'num' }, n(x.list.length)),
        el('td', { class: 'barcol' }, el('div', { class: 'hbar', title: `${x.c}: ${n(x.cmp)} ${label.toLowerCase()}` }, el('i', { style: `width:${(x.cmp / max) * 100}%` }), el('span', {}, n(x.cmp)))),
        el('td', { class: 'num' }, n(sum(x.list, 'impressions'))), el('td', { class: 'num' }, n(sum(x.list, 'views'))),
        el('td', { class: 'num' }, n(x.list.reduce((s, p) => s + (inter(p) || 0), 0))), el('td', { class: 'num' }, n(sum(x.list, 'contacts'))),
        el('td', { class: 'num' }, x.last ? [n(x.last.followers), x.prev ? el('div', { class: `delta ${x.last.followers >= x.prev.followers ? 'up' : 'down'}` }, `${x.last.followers >= x.prev.followers ? '+' : ''}${n(x.last.followers - x.prev.followers)} desde ${fmtDay(x.prev.on_date)}`) : el('div', { class: 'delta muted' }, fmtDay(x.last.on_date))] : '—'),
        el('td', {}, el('button', { type: 'button', class: 'btn ghost small', onclick: () => followersModal(x.c, x.last) }, 'Anotar'))))))));
}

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
const COLS = [['publish_on', 'Fecha'], ['title', 'Pieza'], ['channel', 'Canal'], ['impressions', 'Impr.'], ['views', 'Vistas'], ['reactions', 'Reacc.'], ['comments', 'Coment.'], ['shares', 'Compart.'], ['clicks', 'Clics'], ['contacts', 'Contactos'], ['retention', 'Retención'], ['result', 'Resultado']];
function pieceTable(rows) {
  const k = st.orden, dir = st.desc ? -1 : 1;
  const sorted = [...rows].sort((a, b) => {
    const x = a[k], y = b[k];
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    const text = ['publish_on', 'title', 'channel', 'result'].includes(k);
    return (text ? String(x).localeCompare(String(y), 'es') : Number(x) - Number(y)) * dir;
  });
  const th = ([key, t]) => el('th', { class: ['title', 'channel', 'result', 'publish_on'].includes(key) ? '' : 'num', 'aria-sort': st.orden === key ? (st.desc ? 'descending' : 'ascending') : null },
    el('button', { type: 'button', class: 'sortbtn', onclick: () => { if (st.orden === key) st.desc = !st.desc; else { st.orden = key; st.desc = !['title', 'channel'].includes(key); } save(); draw(); } }, t, st.orden === key ? (st.desc ? ' ↓' : ' ↑') : ''));
  return el('section', { class: 'card statcard' },
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, `Por pieza (${rows.length})`), el('span', { class: 'muted' }, 'Pulsa una columna para ordenar.')),
    rows.length ? el('div', { class: 'tablewrap' }, el('table', { class: 'stat pieces' },
      el('thead', {}, el('tr', {}, COLS.map(th), el('th', {}, ''))),
      el('tbody', {}, sorted.map((p) => el('tr', { class: hasData(p) ? '' : 'nodata' },
        el('td', { class: 'nowrap' }, fmtDay(p.publish_on)),
        el('td', { class: 'ptitle' }, el('span', { class: 'fmt' }, p.format || ''), p.published_url ? el('a', { href: p.published_url, target: '_blank', rel: 'noopener' }, p.title) : p.title),
        el('td', { class: 'nowrap' }, p.channel || '—'),
        ['impressions', 'views', 'reactions', 'comments', 'shares', 'clicks', 'contacts'].map((m) => el('td', { class: 'num' }, n(p[m]))),
        el('td', { class: 'num' }, p.retention != null ? `${n(p.retention * 100)} %` : '—'),
        el('td', {}, p.result ? el('span', { class: `pill ${p.result === 'Funcionó' ? '' : p.result === 'No funcionó' ? 'bad' : 'warn'}` }, p.result) : '—'),
        el('td', {}, el('button', { type: 'button', class: 'btn ghost small', onclick: () => statsModal(p) }, 'Anotar'))))))) : el('p', { class: 'muted' }, 'No hay piezas publicadas con estos filtros.'));
}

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
