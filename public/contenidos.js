// Contenidos: tablero por estados, calendario, secuencia de correos y «Mis tareas». Los datos vienen de Postgres;
// cada cambio se guarda aquí y se sube a Notion si está conectado.
import { el, api, toast, openModal, askConfirm, askText, icon, today, fmtDay, iso } from './ui.js';

const COL = { 'Vídeo largo': '#e4572e', Short: '#d4537e', Reel: '#7f5af0', Carrusel: '#1d9e75', Post: '#ba7517', Story: '#8a8a8a', 'Post LinkedIn': '#0a66c2', 'Vídeo LinkedIn': '#3b5bdb', Correo: '#0f766e' };
const col = (f) => COL[f] || '#8a8a8a';
const VIEWS = [['calendario', 'Calendario'], ['cadenas', 'Cadenas'], ['ideas', 'Ideas'], ['tablero', 'Tablero'], ['tareas', 'Tareas'], ['correos', 'Correos']];
const NOTION = (id) => `https://app.notion.com/p/${id}`;

let meta = null, piezas = [], root = null, current = 'calendario';
const st = { canal: '', formato: '', serie: '', buscar: '' };
try { Object.assign(st, JSON.parse(localStorage.getItem('mk-contenidos-filtros') || '{}'), { buscar: '', calVer: 'todo', serie: '' }); } catch { /* sin filtros guardados */ }
let month = new Date(); month.setDate(1);

const saveFilters = () => { try { localStorage.setItem('mk-contenidos-filtros', JSON.stringify({ canal: st.canal, formato: st.formato })); } catch { /* sin almacenamiento */ } };
const idx = (e) => meta.estados.indexOf(e);
const byId = (id) => piezas.find((p) => p.id === id);
const visible = () => {
  const b = st.buscar.trim().toLowerCase();
  return piezas.filter((p) => (!st.canal || p.channel === st.canal) && (!st.formato || p.format === st.formato) && (!st.serie || p.series === st.serie)
    && (!b || `${p.title} ${p.my_task || ''} ${p.copy || ''}`.toLowerCase().includes(b)));
};
const ABIERTA = (p) => !['Programado', 'Publicado', 'Revisado'].includes(p.status);
// Paso siguiente al marcar la tarea como hecha (salta los estados que no tocan a ese formato).
const SALTO = {
  Short: { Aprobada: 'Editado', Guion: 'Editado', Grabado: 'Editado', Editado: 'Programado' },
  Correo: { Idea: 'Aprobada', Aprobada: 'Guion', Guion: 'Programado', Grabado: 'Programado', Editado: 'Programado' },
  'Post LinkedIn': { Aprobada: 'Guion', Guion: 'Programado', Grabado: 'Programado', Editado: 'Programado' },
};
const siguiente = (p) => (SALTO[p.format]?.[p.status]) || meta.estados[idx(p.status) + 1] || null;
const hecha = (p) => { const to = siguiente(p); if (to) patch(p, { status: to }, `«${p.title.slice(0, 50)}» → ${to}`); };
const late = (p) => p.task_on && p.task_on < today() && ABIERTA(p);
// Tipo de acción de una tarea (para su color): se deduce del texto, sirva la automática o una escrita a mano.
export const ACCIONES = { aprobar: 'Aprobar', escribir: 'Escribir', grabar: 'Grabar', editar: 'Editar o cortar', programar: 'Programar', correo: 'Correo', otra: 'Otra' };
export const accion = (t) => { const x = String(t || '').toLowerCase();
  return /correo/.test(x) ? 'correo' : /grabar/.test(x) ? 'grabar' : /editar|cortar|montar/.test(x) ? 'editar' : /programar|subir|publicar/.test(x) ? 'programar'
    : /aprobar|revisar/.test(x) ? 'aprobar' : /escribir|guion|redactar/.test(x) ? 'escribir' : 'otra'; };
// Tarea pendiente: con texto y fecha, y la pieza aún sin programar ni publicar.
const pendingTask = (p) => Boolean(p.my_task && p.task_on && (ABIERTA(p) || p.status === 'Publicado'));   // Publicado: «Medir los resultados» a la semana
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
export const URG = { atrasada: 'atrasada', hoy: 'para hoy', pronto: 'en 1-2 días', luego: 'más adelante' };
const urgency = (s) => (s < today() ? 'atrasada' : s === today() ? 'hoy' : s <= addDays(today(), 2) ? 'pronto' : 'luego');

// Avisos arriba del todo: atrasadas, hoy y los 2 próximos días (por si se pueden adelantar).
function warnings() {
  const t = piezas.filter((p) => pendingTask(p) && p.task_on <= addDays(today(), 2)).sort((a, b) => (a.task_on < b.task_on ? -1 : 1));
  if (!t.length) return '';
  const n = (u) => t.filter((p) => urgency(p.task_on) === u).length;
  const parts = [n('atrasada') && `${n('atrasada')} atrasada${n('atrasada') > 1 ? 's' : ''}`, n('hoy') && `${n('hoy')} para hoy`, n('pronto') && `${n('pronto')} en los próximos 2 días`].filter(Boolean);
  const urgent = n('atrasada') || n('hoy');
  const open = !sessionStorage.getItem('mk-avisos-cerrados');
  return el('details', { class: `avisos${urgent ? ' urgent' : ''}`, open: open || null, ontoggle: (e) => { try { if (e.target.open) sessionStorage.removeItem('mk-avisos-cerrados'); else sessionStorage.setItem('mk-avisos-cerrados', '1'); } catch { /* sin almacenamiento */ } } },
    el('summary', {}, el('b', {}, 'Avisos: '), parts.join(' · ')),
    el('ul', {}, t.map((p) => { const u = urgency(p.task_on); return el('li', { class: `u-${u}` },
      el('span', { class: 'aw' }, u === 'hoy' ? 'Hoy' : fmtDay(p.task_on)),
      el('button', { type: 'button', class: 'linkish', onclick: () => openPiece(p) }, p.my_task), el('span', { class: 'muted' }, ` · ${p.title}`),
      el('button', { type: 'button', class: 'btn ghost small', title: `Hecha: pasa la pieza a ${siguiente(p)}`, onclick: () => hecha(p) }, 'Hecha')); })));
}
const chip = (f) => el('span', { class: 'fchip', style: `--c:${col(f)}` }, f || 'Sin formato');

async function load() {
  [meta, { piezas }] = await Promise.all([api('GET', '/api/contenidos/meta'), api('GET', '/api/contenidos/piezas')]);
  // Un filtro guardado que ya no existe en las listas escondería todo sin que se vea en el desplegable: fuera.
  if (st.canal && !meta.canales.includes(st.canal)) st.canal = '';
  if (st.formato && !meta.formatos.includes(st.formato)) st.formato = '';
}

export async function render(view, ctx) {
  current = view === 'mis-tareas' ? 'tareas' : VIEWS.some(([k]) => k === view) ? view : 'calendario';
  await load();
  root = el('div', { class: 'contenidos' });
  root._ctx = ctx;
  draw();
  return root;
}

function draw() {
  if (!root) return;
  familias();
  const n = meta.notion;
  const pend = piezas.filter((p) => pendingTask(p) && p.task_on <= today()).length;
  const nPend = piezas.filter((p) => p.notion_pending).length;
  const status = n.has_token
    ? `Conectado con Notion${n.last_sync ? ` · última sincronización ${new Date(n.last_sync).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}${n.last_error ? ' · la última falló' : ''}`
    : 'Notion sin conectar: los cambios se guardan aquí y se subirán al conectarlo';
  const head = el('div', { class: 'pagehead' },
    el('div', { class: 'grow' }, el('h1', {}, 'Contenidos'),
      el('p', { class: 'muted sub' }, `${piezas.length} piezas · `, el('span', { class: pend ? 'late' : '' }, `${pend} ${pend === 1 ? 'tarea' : 'tareas'} para hoy o atrasadas`), ` · ${status}`, nPend ? ` · ${nPend} ${nPend === 1 ? 'cambio' : 'cambios'} por subir a Notion` : '')),
    el('div', { class: 'row' },
      n.has_token ? el('button', { type: 'button', class: 'btn ghost', onclick: sync }, icon('sync'), 'Traer de Notion') : (root._ctx.isAdmin ? el('a', { class: 'btn ghost', href: '#/ajustes/notion' }, 'Conectar Notion') : ''),
      el('button', { type: 'button', class: 'btn', onclick: () => openPieceFull(null) }, icon('mas'), 'Nueva pieza')));
  const tabs = el('nav', { class: 'tabs viewtabs', 'aria-label': 'Vistas de Contenidos' }, VIEWS.map(([k, t]) =>
    el('a', { href: `#/contenidos/${k}`, class: k === current ? 'on' : '', 'aria-current': k === current ? 'page' : null }, t)));
  const sel = (key, list, label) => el('select', { 'aria-label': label, onchange: (e) => { st[key] = e.target.value; saveFilters(); draw(); } },
    el('option', { value: '' }, label), list.map((v) => el('option', { value: v, selected: st[key] === v }, v)));
  const search = el('input', { type: 'search', placeholder: 'Buscar…', 'aria-label': 'Buscar piezas', value: st.buscar, oninput: (e) => { st.buscar = e.target.value; clearTimeout(draw.h); draw.h = setTimeout(() => { draw(); const s = root.querySelector('input[type=search]'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }, 200); } });
  const used = [...new Set(piezas.map((p) => p.format).filter(Boolean))];
  st.serie = '';   // la serie ya no se usa para filtrar
  const filters = el('div', { class: 'filters' }, sel('canal', meta.canales, 'Todos los canales'), sel('formato', meta.formatos, 'Todos los formatos'), search,
    (st.canal || st.formato || st.buscar) ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => { Object.assign(st, { canal: '', formato: '', serie: '', buscar: '' }); saveFilters(); draw(); } }, 'Quitar filtros') : '');
  const legend = el('div', { class: 'legend', 'aria-label': 'Colores por formato' }, used.map((f) => el('span', {}, el('i', { style: `background:${col(f)}` }), f)));
  const body = current === 'calendario' ? calendar() : current === 'correos' ? emails() : current === 'tareas' ? tasks() : current === 'ideas' ? ideas() : current === 'cadenas' ? cadenas() : board();
  root.replaceChildren(head, warnings(), tabs, current === 'calendario' ? '' : filters, current === 'tablero' ? legend : '', body);
}

async function sync(e) {
  const b = e?.currentTarget; if (b) { b.disabled = true; b.lastChild.textContent = 'Trayendo…'; }
  try {
    const r = await api('POST', '/api/contenidos/notion/sincronizar');
    const x = r.resultado;
    toast(`Notion: ${x.nuevas} nuevas, ${x.actualizadas} actualizadas, ${x.archivadas} archivadas${x.subidas ? `, ${x.subidas} cambios subidos` : ''}${x.fallos ? `, ${x.fallos} sin subir` : ''}.`);
    await load(); draw();
  } catch (er) { toast(er.message); if (b) { b.disabled = false; b.lastChild.textContent = 'Traer de Notion'; } }
}

// Guarda cambios de una pieza y avisa si Notion no los ha aceptado.
async function patch(p, body, okMsg) {
  const prev = { ...p };
  Object.assign(p, body); draw();
  try {
    const r = await api('PATCH', `/api/contenidos/piezas/${p.id}`, body);
    Object.assign(p, r.pieza);
    // Un cambio de estado o de fecha puede traer tarea nueva y piezas derivadas: se recarga todo.
    if (['status', 'publish_on', 'format'].some((k) => k in body)) await load();
    draw();
    if (r.creadas) toast(`Se ${r.creadas === 1 ? 'ha creado 1 pieza derivada' : `han creado ${r.creadas} piezas derivadas`} (microvídeo, shorts o correo).`, 6000);
    if (r.notion?.ok === false) toast(`Guardado aquí, pero Notion no lo ha aceptado: ${r.notion.error}. Se reintentará.`, 7000);
    else if (okMsg) toast(okMsg);
    return true;
  } catch (e) { Object.assign(p, prev); draw(); toast(e.message); return false; }
}
function move(p, d) {
  const k = idx(p.status) + d; if (k < 0 || k >= meta.estados.length) return;
  const to = meta.estados[k];
  patch(p, { status: to }, `«${p.title.slice(0, 50)}» → ${to}`);
}

// ───────── Tablero ─────────
function card(p) {
  const k = idx(p.status);
  const kids = piezas.filter((x) => x.parent_id === p.id).length;
  const c = el('article', { class: 'k', style: `--c:${col(p.format)}`, draggable: 'true', 'data-id': p.id,
    ondragstart: (e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; c.classList.add('dragging'); },
    ondragend: () => c.classList.remove('dragging') },
  el('div', { class: 'kh' }, chip(p.format), el('span', { class: 'ch' }, p.channel || ''), p.notion_pending ? el('span', { class: 'dot', title: 'Cambio aún sin subir a Notion' }) : ''),
  el('button', { type: 'button', class: 't', onclick: () => openPiece(p) }, p.title),
  el('div', { class: 'meta' }, p.publish_on ? `Sale el ${fmtDay(p.publish_on)}` : 'Sin fecha', kids ? ` · ${kids} derivada${kids > 1 ? 's' : ''}` : '',
    p.published_url ? [' · ', el('a', { href: p.published_url, target: '_blank', rel: 'noopener' }, 'ver publicado')] : ''),
  p.my_task ? el('div', { class: `task acc-${accion(p.my_task)}` + (late(p) ? ' late' : '') }, p.my_task, p.task_on ? ` · ${fmtDay(p.task_on)}` : '') : '',
  el('div', { class: 'mv' }, k > 0 ? el('button', { type: 'button', class: 'btn ghost small', 'aria-label': `Mover a ${meta.estados[k - 1]}`, onclick: () => move(p, -1) }, `← ${meta.estados[k - 1]}`) : el('span'),
    k < meta.estados.length - 1 ? el('button', { type: 'button', class: 'btn ghost small', 'aria-label': `Mover a ${meta.estados[k + 1]}`, onclick: () => move(p, 1) }, `${meta.estados[k + 1]} →`) : ''));
  return c;
}
function board() {
  const v = visible().sort((a, b) => (a.publish_on || '9') < (b.publish_on || '9') ? -1 : 1);
  // Las ideas viven en su pestaña (almacén de ideas); el tablero empieza en Aprobada.
  return el('div', { class: 'board' }, meta.estados.filter((e) => e !== 'Idea').map((e) => {
    const it = v.filter((p) => p.status === e);
    const colEl = el('section', { class: 'col', 'aria-label': e,
      ondragover: (ev) => { ev.preventDefault(); colEl.classList.add('over'); }, ondragleave: () => colEl.classList.remove('over'),
      ondrop: (ev) => { ev.preventDefault(); colEl.classList.remove('over'); const p = byId(ev.dataTransfer.getData('text/plain')); if (p && p.status !== e) { patch(p, { status: e }, `«${p.title.slice(0, 50)}» → ${e}`); } } },
    el('h2', {}, el('span', {}, e), el('span', { class: 'n' }, it.length)), it.map(card));
    return colEl;
  }));
}

// ───────── Calendario ─────────
// Publicaciones: color del formato. Tareas: color según lo urgentes que son.
// Publicada: ✓ en verde con su cifra principal. Fecha pasada sin marcar como publicada: «¿Salió?».
const PUBLICADA = (p) => ['Publicado', 'Revisado'].includes(p.status);
const NUMF = new Intl.NumberFormat('es-ES');
const cifra = (p) => (p.views != null ? `${NUMF.format(p.views)} vistas` : p.impressions != null ? `${NUMF.format(p.impressions)} impr.` : '');
// Etiqueta encima del título: de qué red y qué tipo de pieza es.
// ───────── Familias: cada post y cada vídeo con su código y su color; lo que sale de él lleva lo mismo ─────────
// L7 = 7.º post de LinkedIn (por fecha), V4 = vídeo 4 (el número del título). El color separa familias vecinas.
let FAM = new Map();
const MADRES = ['Post LinkedIn', 'Vídeo largo'];
const porFecha = (a, b) => ((a.publish_on || '9999') < (b.publish_on || '9999') ? -1 : (a.publish_on || '9999') > (b.publish_on || '9999') ? 1 : a.title < b.title ? -1 : 1);
function familias() {
  FAM = new Map();
  const conHijas = new Set(piezas.filter((p) => p.parent_id).map((p) => p.parent_id));
  const n = {};
  piezas.filter((p) => MADRES.includes(p.format) || conHijas.has(p.id)).sort(porFecha).forEach((p, i) => {
    const pre = p.format === 'Vídeo largo' ? 'V' : p.format === 'Post LinkedIn' ? 'L' : p.format === 'Reel' ? 'R' : 'P';
    n[pre] = (n[pre] || 0) + 1;
    const num = p.format === 'Vídeo largo' ? /v[ií]deo\s*(\d+)/i.exec(p.title)?.[1] : null;
    FAM.set(p.id, { code: `${pre}${num ?? n[pre]}`, hue: Math.round((i * 137.508) % 360), madre: p });
  });
}
const famOf = (p) => FAM.get(p.parent_id) || FAM.get(p.id) || null;
const famBadge = (p) => {
  const f = famOf(p); if (!f) return '';
  const hija = f.madre.id !== p.id;
  return el('span', { class: `fam${hija ? ' hija' : ''}`, style: `--fh:${f.hue}`, title: hija ? `Sale de ${f.code}: ${f.madre.title}` : `${f.code}: ${f.madre.title}` }, hija ? `↳ ${f.code}` : f.code);
};
// Pasos de una familia, en orden: cada tarea y cada salida (el mismo día, primero la tarea y luego lo que sale).
const NOMBRE_PIEZA = { 'Post LinkedIn': 'Sale el post', 'Vídeo largo': 'Sale el vídeo', 'Vídeo LinkedIn': 'Sale el microvídeo', Correo: 'Sale el correo', Short: 'Sale el short', Reel: 'Sale el reel' };
function pasosFamilia(code) {
  const f = [...FAM.values()].find((x) => x.code === code); if (!f) return [];
  const ps = piezas.filter((p) => p.id === f.madre.id || p.parent_id === f.madre.id);
  const pasos = [];
  for (const p of ps) {
    const nShort = p.format === 'Short' ? (/short\s*(\d+)/i.exec(p.title) || [])[1] : null;
    if (pendingTask(p)) pasos.push({ key: `${p.id}:t`, fecha: p.task_on, tarea: true, texto: `${p.my_task}${nShort ? ` (short ${nShort})` : ''}`, p });
    if (p.publish_on) pasos.push({ key: `${p.id}:p`, fecha: p.publish_on, tarea: false, texto: `${PUBLICADA(p) ? '✓ ' : ''}${NOMBRE_PIEZA[p.format] || 'Sale'}${nShort ? ` ${nShort}` : ''}`, p });
  }
  const madreAntes = (a, b) => (a.p.id === f.madre.id ? -1 : b.p.id === f.madre.id ? 1 : 0);
  pasos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.tarea !== b.tarea ? (a.tarea ? -1 : 1) : madreAntes(a, b) || (a.p.title < b.p.title ? -1 : 1)));
  return pasos.map((x, i) => ({ ...x, n: i + 1 }));
}
// Al pasar por una pieza del calendario se resalta su familia, se numeran sus pasos y se dibuja el camino con flechas.
const SVGNS = 'http://www.w3.org/2000/svg';
const borde = (r, hacia) => { // punto del borde del rectángulo r en dirección al punto «hacia»
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = hacia.x - cx, dy = hacia.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const t = Math.min(dx ? (r.w / 2) / Math.abs(dx) : Infinity, dy ? (r.h / 2) / Math.abs(dy) : Infinity);
  return { x: cx + dx * t, y: cy + dy * t };
};
const RUTA_VACIA = () => el('span', { class: 'muted' }, 'Pasa el ratón por un post, un vídeo o un correo y verás su camino: los pasos en orden, con flechas.');
function dibujarCamino(cont, code) {
  cont.querySelector('.camino')?.remove();
  cont.querySelectorAll('[data-paso]').forEach((x) => delete x.dataset.paso);
  const ruta = cont.parentElement?.querySelector('.famruta');  // encima del calendario; si crece, tapa la leyenda, no empuja el calendario
  if (!code) { ruta?.classList.remove('on'); ruta?.replaceChildren(RUTA_VACIA()); return; }
  const pasos = pasosFamilia(code), f = [...FAM.values()].find((x) => x.code === code);
  const base = cont.getBoundingClientRect();
  const puntos = [];
  for (const s of pasos) {
    const b = cont.querySelector(`[data-paso-key="${s.key}"]`); if (!b) continue;
    b.dataset.paso = s.n;
    const r = b.getBoundingClientRect();
    puntos.push({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
  }
  if (ruta) {
    ruta.classList.add('on'); ruta.style.setProperty('--fh', f.hue);
    ruta.replaceChildren(el('span', { class: 'famruta-t' }, famBadge(f.madre), ' Camino:'),
      ...pasos.flatMap((s, i) => [i ? el('span', { class: 'famflecha', 'aria-hidden': 'true' }, '→') : '',
        el('span', { class: `fampaso${s.tarea ? ' t' : ''}${PUBLICADA(s.p) && !s.tarea ? ' ok' : ''}` }, el('b', {}, s.n), ` ${s.texto} `, el('small', {}, fmtDay(s.fecha)))]));
  }
  if (puntos.length < 2) return;
  const color = `hsl(${f.hue} 62% 42%)`;
  const svg = lienzo('camino', base);
  for (let i = 1; i < puntos.length; i++) svg.append(...flechaCurva(puntos[i - 1], puntos[i], color, (i - 1) * 70));
  cont.append(svg);
}
const lienzo = (clase, base) => {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', clase); svg.setAttribute('width', base.width); svg.setAttribute('height', base.height); svg.setAttribute('aria-hidden', 'true');
  return svg;
};
// Flecha curva de la caja a a la caja b (rectángulos relativos al calendario). Devuelve el trazo y la punta.
function flechaCurva(a, b, color, retraso = null) {
    const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const p0 = borde(a, cb), p1 = borde(b, ca);
    // Curva suave: se dobla hacia un lado para no tapar el texto cuando van en la misma columna o fila.
    const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2, dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1;
    const curva = Math.min(40, len * 0.25), qx = mx - (dy / len) * curva, qy = my + (dx / len) * curva;
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`);
    path.setAttribute('stroke', color); path.setAttribute('pathLength', '1');
    if (retraso != null) path.style.animationDelay = `${retraso}ms`;
    // Punta de flecha: triángulo en la dirección con la que llega la curva.
    const ang = Math.atan2(p1.y - qy, p1.x - qx), L = 9, A = 0.45;
    const punta = document.createElementNS(SVGNS, 'path');
    punta.setAttribute('class', 'punta'); punta.setAttribute('fill', color);
    punta.setAttribute('d', `M${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L${(p1.x - L * Math.cos(ang - A)).toFixed(1)} ${(p1.y - L * Math.sin(ang - A)).toFixed(1)} L${(p1.x - L * Math.cos(ang + A)).toFixed(1)} ${(p1.y - L * Math.sin(ang + A)).toFixed(1)}Z`);
    if (retraso != null) punta.style.animationDelay = `${retraso + 380}ms`;
    return [path, punta];
}
// Flechas azules de cada post de LinkedIn a su microvídeo (los dos tienen que verse en el mes). Desde el 2-dic-2026 (Pascual: «te has
// dejado flechas activadas») no están siempre a la vista: salen solo al pasar el ratón por una pieza de ese recorrido, como el camino.
// Se redibujan cuando cambia el tamaño del calendario; en el móvil (agenda) el calendario no se ve y no se dibuja nada.
const LI_AZUL = '#0a66c2';
function enlacesLinkedIn(cont) {
  cont.querySelector('.li-enlaces')?.remove();
  const base = cont.getBoundingClientRect();
  if (!base.width) return;
  const caja = (x) => { const r = x.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; };
  const svg = lienzo('li-enlaces', base);
  for (const v of cont.querySelectorAll('[data-li-de]')) {
    const post = cont.querySelector(`[data-paso-key="${v.dataset.liDe}:p"]`);
    if (!post) continue;
    const g = document.createElementNS(SVGNS, 'g');
    if (v.dataset.hecho && post.dataset.hecho) g.setAttribute('class', 'hecho');
    g.dataset.fam = post.dataset.fam || v.dataset.fam || '';
    if (g.dataset.fam && g.dataset.fam === cont.dataset.focus) g.classList.add('on');
    g.append(...flechaCurva(caja(post), caja(v), LI_AZUL));
    svg.append(g);
  }
  if (svg.childNodes.length) cont.prepend(svg);
}
const resaltarFamilia = (cont) => {
  const liOn = (k) => cont.querySelectorAll('.li-enlaces g').forEach((g) => g.classList.toggle('on', Boolean(k) && g.dataset.fam === k));
  const apagar = () => { cont.dataset.focus = ''; cont.classList.remove('fam-focus'); cont.querySelectorAll('.fam-on').forEach((x) => x.classList.remove('fam-on')); liOn(''); dibujarCamino(cont, ''); };
  cont.addEventListener('mouseover', (e) => {
    const k = e.target.closest('[data-fam]')?.dataset.fam;
    if (!k) { if (cont.dataset.focus && !e.target.closest('.day')) apagar(); return; }
    if (k === cont.dataset.focus) return;
    cont.dataset.focus = k;
    cont.classList.add('fam-focus');
    cont.querySelectorAll('[data-fam]').forEach((x) => x.classList.toggle('fam-on', x.dataset.fam === k));
    liOn(k);
    dibujarCamino(cont, k);
  });
  cont.addEventListener('mouseleave', apagar);
};
const RED = (p) => {
  const f = p.format || '', c = (p.channel || '').toLowerCase();
  if (f === 'Correo' || c === 'email') return ['mail', '✉', 'Correo'];
  if (f === 'Reel' || c.includes('instagram')) return ['ig', 'IG', f || 'Instagram'];
  if (/linkedin/i.test(f) || c.includes('linkedin')) return ['li', 'in', f.replace(/LinkedIn/i, '').trim() ? f : 'LinkedIn'];
  if (/v[ií]deo/i.test(f) || c.includes('youtube')) return ['yt', 'YT', f === 'Vídeo largo' ? 'Vídeo YouTube' : (f || 'YouTube')];
  return ['otro', '•', f || 'Sin formato'];
};
// Icono de LinkedIn (el «in» blanco sobre el cuadrado azul), dibujado aquí para no cargar nada de fuera.
const LI_ICONO = () => {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('class', 'redb li-ico'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect width="16" height="16" rx="3" fill="#0a66c2"/><circle cx="4.3" cy="4.3" r="1.35" fill="#fff"/><rect x="3.2" y="6.3" width="2.2" height="6.5" fill="#fff"/>'
    + '<path fill="#fff" d="M7.1 6.3h2.1v.9c.4-.6 1.1-1.1 2.2-1.1 1.8 0 2.5 1.1 2.5 3v3.7h-2.2V9.5c0-.8-.2-1.4-1-1.4s-1.4.6-1.4 1.4v3.3H7.1z"/>';
  return s;
};
const redTag = (p) => { const [k, ini, txt] = RED(p); return el('span', { class: `evtop red-${k}` }, famBadge(p), k === 'li' ? LI_ICONO() : el('i', { class: 'redb', 'aria-hidden': 'true' }, ini), txt); };
// Microvídeo de LinkedIn que sale de un post: se une a él con una flecha azul fija en el calendario.
const liDe = (p) => (p.format === 'Vídeo LinkedIn' && p.parent_id && byId(p.parent_id)?.format === 'Post LinkedIn' ? p.parent_id : null);
const evBtn = (p, cls, extra, title, linea) => el('button', { type: 'button', class: `ev pub ${extra} ${cls}`, style: `--c:${col(p.format)};--fh:${famOf(p)?.hue ?? 200}`, 'data-fam': famOf(p)?.code || null, 'data-paso-key': `${p.id}:p`, 'data-li-de': liDe(p), 'data-hecho': PUBLICADA(p) ? '1' : null, title, onclick: () => openPiece(p) },
  redTag(p), el('span', { class: 'evl' }, ...linea));
const ev = (p, cls = '') => {
  if (PUBLICADA(p)) {
    const c = cifra(p);
    return evBtn(p, cls, 'done', `Publicado · ${p.format || ''} · ${p.title}${c ? ` · ${c}` : ''}${p.result ? ` · ${p.result}` : ''}`,
      [el('b', { class: 'okmark' }, '✓'), ' ', p.title, c ? el('span', { class: 'evm' }, ` · ${c}`) : '']);
  }
  if (p.publish_on && p.publish_on < today()) {
    return evBtn(p, cls, 'overdue', `La fecha ya pasó y la pieza sigue en «${p.status}». Si salió, márcala como publicada. · ${p.title}`, [el('b', {}, '¿Salió?'), ' ', p.title]);
  }
  // Por salir: se ve el estado real. Programado (ya listo) va marcado; lo demás, más apagado y con el paso en que está.
  const prog = p.status === 'Programado';
  return evBtn(p, cls, prog ? 'prog' : 'wip', `${prog ? 'Programado' : `Aún en «${p.status}»`} · sale el ${fmtDay(p.publish_on)} · ${p.format || ''} · ${p.title}`,
    [el('b', {}, prog ? '⏱ Programado' : p.status), ' ', p.title]);
};
const evTask = (p, cls = '') => {
  const u = urgency(p.task_on), k = accion(p.my_task);
  return el('button', { type: 'button', class: `ev task-ev acc-${k}${u === 'atrasada' ? ' late' : ''} ${cls}`, style: `--fh:${famOf(p)?.hue ?? 200}`, 'data-fam': famOf(p)?.code || null, 'data-paso-key': `${p.id}:t`, title: `Tarea (${URG[u]}) · ${p.my_task} · ${p.title}`, onclick: () => openPiece(p) },
    el('span', { class: 'evl' }, el('b', {}, u === 'atrasada' ? '⚠ ' : '', p.my_task)), el('span', { class: 'evl evsub' }, famBadge(p), ' ', p.title));
};
function calendarOld() {
  const v = visible(), y = month.getFullYear(), m = month.getMonth();
  const showPub = st.calVer !== 'tareas', showTask = st.calVer !== 'pub';
  const first = new Date(y, m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const cells = [], agenda = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i === 35 && d.getMonth() !== m) break;
    const s = iso(d);
    const tk = showTask ? v.filter((p) => pendingTask(p) && p.task_on === s) : [];
    const pb = showPub ? v.filter((p) => p.publish_on === s) : [];
    const items = (wrap) => [...tk.map((p) => evTask(p, wrap)), ...pb.map((p) => ev(p, wrap))];
    cells.push(el('div', { class: `day${d.getMonth() !== m ? ' out' : ''}${s === today() ? ' today' : ''}` }, el('div', { class: 'n' }, d.getDate()), items('')));
    if (d.getMonth() === m && (tk.length || pb.length)) agenda.push(el('div', { class: `aday${s === today() ? ' today' : ''}` }, el('div', { class: 'ad' }, s === today() ? 'Hoy' : d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })), el('div', {}, items('wrap'))));
  }
  const none = v.filter((p) => !p.publish_on && !['Publicado', 'Revisado'].includes(p.status));
  const go = (n) => { if (n === 0) { month = new Date(); month.setDate(1); } else month.setMonth(month.getMonth() + n); draw(); };
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Qué ver en el calendario' }, [['todo', 'Todo'], ['tareas', 'Mis tareas'], ['pub', 'Publicaciones']].map(([k, t]) =>
    el('button', { type: 'button', class: (st.calVer || 'todo') === k ? 'on' : '', 'aria-pressed': String((st.calVer || 'todo') === k), onclick: () => { st.calVer = k; saveFilters(); draw(); } }, t)));
  // Cuántas cosas hay este mes y, si los filtros o el modo esconden algo, aviso con botón para verlo todo.
  const enMes = (d) => d && d.slice(0, 7) === `${y}-${String(m + 1).padStart(2, '0')}`;
  const totPub = piezas.filter((p) => enMes(p.publish_on)).length, totTask = piezas.filter((p) => pendingTask(p) && enMes(p.task_on)).length;
  const verPub = showPub ? v.filter((p) => enMes(p.publish_on)).length : 0, verTask = showTask ? v.filter((p) => pendingTask(p) && enMes(p.task_on)).length : 0;
  const oculto = verPub < totPub || verTask < totTask;
  const resumenMes = el('p', { class: `calcount${oculto ? ' hidden-some' : ''}` },
    `Este mes: ${verPub} ${verPub === 1 ? 'publicación' : 'publicaciones'} y ${verTask} ${verTask === 1 ? 'tarea' : 'tareas'}`,
    oculto ? [` · hay ${totPub - verPub + totTask - verTask} escondidas por ${st.calVer !== 'todo' ? `el modo «${st.calVer === 'pub' ? 'Publicaciones' : 'Mis tareas'}»` : ''}${st.calVer !== 'todo' && (st.canal || st.formato || st.buscar) ? ' y ' : ''}${st.canal || st.formato || st.buscar ? 'los filtros' : ''} `,
      el('button', { type: 'button', class: 'btn small', onclick: () => { Object.assign(st, { calVer: 'todo', canal: '', formato: '', buscar: '' }); saveFilters(); draw(); } }, 'Ver todo')] : '');
  const key = el('div', { class: 'legend callegend' },
    showTask ? [...Object.entries(ACCIONES).filter(([k]) => k !== 'otra').map(([k, t]) => el('span', {}, el('i', { class: `acc-${k}` }), t)), el('span', {}, el('b', { class: 'latekey' }, '⚠'), 'Tarea atrasada')] : '',
    showPub ? [el('span', {}, el('i', { class: 'progkey' }), '⏱ Programado (listo)'), el('span', {}, el('i', { class: 'pubkey' }), 'Por salir, aún en preparación (Guion, Grabado…)'), el('span', {}, el('i', { class: 'donekey' }), 'Publicado'), el('span', {}, el('i', { class: 'overkey' }), '¿Salió? (fecha pasada sin marcar)')] : '');
  return el('div', {},
    el('div', { class: 'calhead' }, el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Mes anterior', onclick: () => go(-1) }, '←'),
      el('h2', {}, (([m0, ...r]) => m0.toUpperCase() + r.join(''))(first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))),
      seg,
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => go(0) }, 'Hoy'), el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Mes siguiente', onclick: () => go(1) }, '→')),
    resumenMes, key,
    el('div', { class: 'famruta-sitio' }, el('div', { class: 'famruta', 'aria-live': 'polite' }, RUTA_VACIA())),
    (() => { const c = el('div', { class: 'cal' }, ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => el('div', { class: 'dow' }, d)), cells); resaltarFamilia(c);
      new ResizeObserver(() => enlacesLinkedIn(c)).observe(c); return c; })(),
    el('div', { class: 'agenda' }, agenda.length ? agenda : el('p', { class: 'muted' }, 'Nada este mes.')),
    showPub ? el('div', { class: 'tray' }, el('h2', {}, `Sin fecha de publicación (${none.length})`), el('div', { class: 'list' }, none.map((p) => el('button', { type: 'button', class: 'ev pub wrap', style: `--c:${col(p.format)}`, onclick: () => openPiece(p) }, redTag(p), el('span', { class: 'evl' }, el('b', {}, p.status), ' ', p.title))))) : '');
}


// ───────── Calendario sencillo y ficha esquemática (2-dic-2026, Pascual) ─────────
// Solapas por canal (Todos, YouTube, Instagram, LinkedIn, Correo). En cada día, una línea por cosa: canal, acción y pieza.
// La ficha enseña los pasos de la pieza en fila, el actual resaltado y solo lo que pide ese paso, con «Avanzar».
const CANALES = [['', 'Todos'], ['yt', 'YouTube'], ['ig', 'Instagram'], ['li', 'LinkedIn'], ['mail', 'Correo']];
const chanOf = (p) => RED(p)[0];
const CH_ICO = { yt: '▶', ig: '◎', li: 'in', mail: '✉', otro: '•' };
const chIco = (k) => el('i', { class: `chico ch-${k}`, 'aria-hidden': 'true' }, CH_ICO[k] || '•');
// Pasos de cada formato: en qué estado está la pieza mientras se hace (at) y a cuál pasa al terminarlo (to).
const P = (label, at, to, que) => ({ label, at, to, que });
const VIDEO = [P('Aprobar', 'Idea', 'Aprobada'), P('Guion', 'Aprobada', 'Guion', 'guion'), P('Grabar', 'Guion', 'Grabado', 'grabar'), P('Editar', 'Grabado', 'Editado', 'editar'),
  P('Programar', 'Editado', 'Programado', 'programar'), P('Publicar', 'Programado', 'Publicado', 'publicar'), P('Resultados', 'Publicado', 'Revisado', 'resultados')];
const PASOS = {
  'Vídeo largo': VIDEO, Reel: VIDEO, 'Vídeo LinkedIn': VIDEO,
  Short: [P('Aprobar', 'Idea', 'Aprobada'), P('Cortar', 'Aprobada', 'Editado', 'editar'), P('Programar', 'Editado', 'Programado', 'programar'), P('Publicar', 'Programado', 'Publicado', 'publicar'), P('Resultados', 'Publicado', 'Revisado', 'resultados')],
  'Post LinkedIn': [P('Aprobar', 'Idea', 'Aprobada'), P('Escribir', 'Aprobada', 'Guion', 'texto'), P('Revisar y programar', 'Guion', 'Programado', 'programar'), P('Publicar', 'Programado', 'Publicado', 'publicar'), P('Resultados', 'Publicado', 'Revisado', 'resultados')],
  Correo: [P('Aprobar', 'Idea', 'Aprobada'), P('Redactar', 'Aprobada', 'Guion', 'texto'), P('Programar en Funnels', 'Guion', 'Programado', 'funnels'), P('Enviado', 'Programado', 'Publicado', 'publicar'), P('Resultados', 'Publicado', 'Revisado', 'resultados')],
};
const GENERALES = [P('Aprobar', 'Idea', 'Aprobada'), P('Preparar', 'Aprobada', 'Guion', 'texto'), P('Programar', 'Guion', 'Programado', 'programar'), P('Publicar', 'Programado', 'Publicado', 'publicar'), P('Resultados', 'Publicado', 'Revisado', 'resultados')];
const pasosDe = (p) => PASOS[p.format] || GENERALES;
// Paso en el que está la pieza (null si está terminada).
const pasoActual = (p) => { const ps = pasosDe(p); return ps.find((x) => x.at === p.status) || ps.find((x) => idx(x.to) > idx(p.status)) || null; };

function calendar() {
  const y = month.getFullYear(), m = month.getMonth();
  const ch = st.chan || '';
  const v = piezas.filter((p) => !ch || chanOf(p) === ch);
  const first = new Date(y, m, 1), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const cells = [], agenda = [];
  const linea = (p, tipo) => {
    const k = chanOf(p), paso = pasoActual(p), late = tipo === 'tarea' && p.task_on < today();
    const accionTxt = tipo === 'tarea' ? (paso?.label || p.my_task) : PUBLICADA(p) ? '✓ Publicado' : p.publish_on < today() ? '¿Salió?' : 'Sale';
    return el('button', { type: 'button', class: `cl cl-${tipo}${late ? ' late' : ''}${PUBLICADA(p) && tipo === 'sale' ? ' done' : ''}`, title: `${accionTxt} · ${p.title}${tipo === 'tarea' && p.my_task ? ` · ${p.my_task}` : ''}`, onclick: () => openPiece(p) },
      chIco(k), el('b', {}, late ? '⚠ ' : '', accionTxt), el('span', {}, p.title));
  };
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    if (i === 35 && d.getMonth() !== m) break;
    const s = iso(d);
    const items = () => [...v.filter((p) => pendingTask(p) && p.task_on === s).map((p) => linea(p, 'tarea')), ...v.filter((p) => p.publish_on === s).map((p) => linea(p, 'sale'))];
    const its = items();
    cells.push(el('div', { class: `cday${d.getMonth() !== m ? ' out' : ''}${s === today() ? ' today' : ''}` }, el('div', { class: 'n' }, d.getDate()), its));
    if (d.getMonth() === m && its.length) agenda.push(el('div', { class: `aday${s === today() ? ' today' : ''}` }, el('div', { class: 'ad' }, s === today() ? 'Hoy' : d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })), el('div', {}, items())));   // la lista del móvil, con sus propias líneas
  }
  const go = (n) => { if (n === 0) { month = new Date(); month.setDate(1); } else month.setMonth(month.getMonth() + n); draw(); };
  const tabsCh = el('div', { class: 'chtabs', role: 'tablist', 'aria-label': 'Canal' }, CANALES.map(([k, t]) => {
    const n = piezas.filter((p) => (!k || chanOf(p) === k) && ((pendingTask(p) && p.task_on?.slice(0, 7) === iso(first).slice(0, 7)) || p.publish_on?.slice(0, 7) === iso(first).slice(0, 7))).length;
    return el('button', { type: 'button', role: 'tab', class: `chtab${ch === k ? ' on' : ''}`, 'aria-selected': String(ch === k), onclick: () => { st.chan = k; try { localStorage.setItem('mk-contenidos-canal', k); } catch { /* sin almacenamiento */ } draw(); } }, k ? chIco(k) : '', t, el('small', {}, n));
  }));
  const none = v.filter((p) => !p.publish_on && !PUBLICADA(p));
  return el('div', { class: 'calsimple' },
    tabsCh,
    el('div', { class: 'calhead' }, el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Mes anterior', onclick: () => go(-1) }, '←'),
      el('h2', {}, (([m0, ...r]) => m0.toUpperCase() + r.join(''))(first.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }))),
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => go(0) }, 'Hoy'), el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Mes siguiente', onclick: () => go(1) }, '→')),
    el('div', { class: 'cgrid' }, ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => el('div', { class: 'dow' }, d)), cells),
    el('div', { class: 'agenda' }, agenda.length ? agenda : el('p', { class: 'muted' }, 'Nada este mes.')),
    none.length ? el('details', { class: 'tray' }, el('summary', {}, `Sin fecha de publicación (${none.length})`), el('div', { class: 'list' }, none.map((p) => el('button', { type: 'button', class: 'cl', onclick: () => openPiece(p) }, chIco(chanOf(p)), el('b', {}, pasoActual(p)?.label || p.status), el('span', {}, p.title))))) : '');
}
try { st.chan = localStorage.getItem('mk-contenidos-canal') || ''; } catch { st.chan = ''; }

// Ficha esquemática: cabecera, pasos en fila, lo que pide el paso actual con «Avanzar», y el resto recogido.
function openPiece(p) {
  if (!p) return openPieceFull(null);
  const pasos = pasosDe(p), act = pasoActual(p), iAct = act ? pasos.indexOf(act) : pasos.length;
  const k = chanOf(p), [, , canalTxt] = RED(p);
  const err = el('div', { class: 'err', role: 'alert' });
  const vals = {};   // lo que se escribe en el paso
  const campo = (key, label, input, hint) => { vals[key] = input; input.id = `fx-${key}`; return el('div', { class: 'fxf' }, el('label', { for: input.id }, label), input, hint ? el('small', { class: 'muted' }, hint) : ''); };
  const area = (key, rows, ph) => { const t = el('textarea', { rows, placeholder: ph || '' }); t.value = p[key] ?? ''; return t; };
  const inp = (key, type, ph, attrs = {}) => el('input', { type, value: p[key] ?? '', placeholder: ph || '', ...attrs });
  const esVideo = ['Vídeo largo', 'Reel', 'Vídeo LinkedIn'].includes(p.format);
  // Lo que pide cada paso (lo mínimo).
  const que = act?.que;
  const zona = !act ? el('p', { class: 'muted' }, 'Terminada: ya no quedan pasos.')
    : que === 'guion' ? campo('script', 'Guion', area('script', 12, 'Pega aquí el guion. (Pronto: «Generar con Claude».)'), 'Para avanzar a «Grabar» tiene que haber guion.')
    : que === 'texto' ? campo('copy', p.format === 'Correo' ? 'Texto del correo' : 'Texto de la publicación', area('copy', 10, p.format === 'Correo' ? 'Asunto en la primera línea y, debajo, el correo.' : 'El post tal como sale.'), 'Para avanzar tiene que haber texto.')
    : que === 'grabar' ? el('div', {}, el('p', { class: 'muted' }, p.script ? 'Grábalo con el guion de arriba. Si quieres, deja el enlace del bruto.' : 'Aún no hay guion guardado: vuelve «Atrás» si quieres escribirlo. Si quieres, deja el enlace del bruto.'), campo('drive_url', 'Archivo grabado (Drive)', inp('drive_url', 'url', 'https://…')))
    : que === 'editar' ? campo('drive_url', 'Vídeo editado (Drive)', inp('drive_url', 'url', 'https://…'))
    : que === 'programar' ? campo('copy', esVideo ? 'Texto o descripción de la publicación' : 'Texto de la publicación', area('copy', 5))
    : que === 'funnels' ? el('div', {}, el('p', { class: 'muted' }, 'Copia el correo en AVANIA Funnels, revísalo y déjalo programado para el día de envío. (Pronto: «Enviar a AVANIA Funnels» desde aquí.)'), el('a', { class: 'btn ghost small', href: 'https://app.avania.marketing', target: '_blank', rel: 'noopener' }, icon('abrir'), 'Abrir AVANIA Funnels'))
    : que === 'publicar' ? campo('published_url', p.format === 'Correo' ? 'Enlace del correo (opcional)' : 'Enlace publicado', inp('published_url', 'url', 'https://…'), p.format === 'Correo' ? 'Se marca solo cuando AVANIA Funnels lo envía.' : '')
    : que === 'resultados' ? el('div', { class: 'fxgrid' },
      campo('views', 'Vistas', inp('views', 'number', '', { min: 0 })), campo('interactions', 'Interacciones', inp('interactions', 'number', '', { min: 0 })),
      campo('contacts', 'Contactos', inp('contacts', 'number', '', { min: 0 })),
      campo('result', 'Resultado', el('select', {}, el('option', { value: '' }, '—'), meta.resultados.map((r) => el('option', { value: r, selected: p.result === r }, r)))),
      campo('result_notes', 'Notas', area('result_notes', 2)))
    : el('p', { class: 'muted' }, act.label === 'Aprobar' ? 'Es una idea: apruébala para que empiecen los pasos.' : '');
  const cambios = () => { const c = {}; for (const [key, i] of Object.entries(vals)) if (String(i.value ?? '').trim() !== String(p[key] ?? '').trim()) c[key] = i.value; return c; };
  const avanzar = async () => {
    err.textContent = '';
    const c = cambios(), val = (key) => String((key in c ? c[key] : p[key]) ?? '').trim();
    if (que === 'guion' && !val('script')) { err.textContent = 'Falta el guion.'; return; }
    if (que === 'texto' && !val('copy')) { err.textContent = 'Falta el texto.'; return; }
    if (que === 'publicar' && p.format !== 'Correo' && !val('published_url') && !(await askConfirm({ title: 'Sin enlace publicado', text: '¿Avanzar sin el enlace de la publicación?', ok: 'Avanzar' }))) return;
    if (que === 'resultados' && !val('result')) { err.textContent = 'Elige si funcionó o no.'; return; }
    d.close();
    if (await patch(p, { ...c, status: act.to, my_task: '', task_on: '' }, `«${p.title.slice(0, 50)}»: ${act.label} ✓`)) openPiece(byId(p.id) || p);   // tarea: la automática del paso siguiente
  };
  const atras = async () => { const prev = pasos[iAct - 1]; if (!prev) return; d.close(); if (await patch(p, { ...cambios(), status: prev.at, my_task: '', task_on: '' }, `Vuelve a «${prev.label}»`)) openPiece(byId(p.id) || p); };
  const guardar = async () => { const c = cambios(); if (!Object.keys(c).length) return d.close(); d.close(); await patch(p, c, 'Guardado'); draw(); };
  const fechaT = p.task_on && act ? (p.task_on < today() ? `atrasada desde el ${fmtDay(p.task_on)}` : p.task_on === today() ? 'para hoy' : `para el ${fmtDay(p.task_on)}`) : '';
  const madre = p.parent_id ? byId(p.parent_id) : null, kids = piezas.filter((x) => x.parent_id === p.id).sort(porFecha);
  const rel = (x) => el('button', { type: 'button', class: 'cl', onclick: () => { d.close(); openPiece(x); } }, chIco(chanOf(x)), el('b', {}, x.format || ''), el('span', {}, `${x.title}${x.publish_on ? ` · ${diaCorto(x.publish_on)}` : ''}`));
  const card = el('div', { class: 'card fx' },
    el('div', { class: 'fxhead' }, chIco(k), el('div', { class: 'grow' }, el('div', { class: 'muted fxsub' }, `${canalTxt} · ${p.format || 'Sin formato'}${p.publish_on ? ` · sale el ${fmtDay(p.publish_on)}` : ' · sin fecha'}`), el('h2', {}, p.title)),
      el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Cerrar', onclick: () => d.close() }, '✕')),
    el('ol', { class: 'fxsteps' }, pasos.map((x, i) => el('li', { class: i < iAct ? 'ok' : i === iAct ? 'now' : '' }, el('span', {}, i < iAct ? '✓' : i + 1), x.label))),
    p.script && que === 'grabar' ? el('details', { class: 'fxbox', open: true }, el('summary', {}, 'Guion'), el('pre', { class: 'fxpre' }, p.script)) : '',
    act ? el('div', { class: 'fxnow' },
      el('div', { class: 'fxnowh' }, el('b', {}, `Ahora: ${act.label}`), p.my_task && p.my_task !== act.label ? el('span', { class: 'muted' }, ` · ${p.my_task}`) : '', fechaT ? el('span', { class: p.task_on < today() ? 'late' : 'muted' }, ` · ${fechaT}`) : ''),
      zona, err,
      el('div', { class: 'row fxbtns' }, iAct > 0 ? el('button', { type: 'button', class: 'btn ghost', onclick: atras }, '← Atrás') : '', el('span', { class: 'grow' }),
        el('button', { type: 'button', class: 'btn ghost', onclick: guardar }, 'Guardar'),
        el('button', { type: 'button', class: 'btn', onclick: avanzar }, `Avanzar →${pasos[iAct + 1] ? ` ${pasos[iAct + 1].label}` : ' Hecho'}`)))
      : el('div', { class: 'fxnow done' }, el('b', {}, '✓ Terminada'), PUBLICADA(p) && cifra(p) ? el('span', { class: 'muted' }, ` · ${cifra(p)}`) : ''),
    p.script && que !== 'guion' && que !== 'grabar' ? el('details', { class: 'fxbox' }, el('summary', {}, 'Guion'), el('pre', { class: 'fxpre' }, p.script)) : '',
    madre || kids.length ? el('details', { class: 'fxbox', open: true }, el('summary', {}, madre ? 'Sale de / salen de esta' : `Salen de esta pieza (${kids.length})`), madre ? rel(madre) : '', ...kids.map(rel)) : '',
    el('div', { class: 'row fxfoot' }, el('button', { type: 'button', class: 'linkish', onclick: () => { d.close(); openPieceFull(p); } }, 'Todos los datos de la pieza →')));
  const d = openModal(card, { label: p.title, cls: 'wide-modal' });
}

// ───────── Correos ─────────
function emails() {
  const num = (t) => { const m = String(t).match(/Correo\s+(\d+)/i); return m ? +m[1] : 99; };
  const list = visible().filter((p) => p.format === 'Correo' || p.channel === 'Email').sort((a, b) => num(a.title) - num(b.title) || (a.title < b.title ? -1 : 1));
  const ready = list.filter((p) => idx(p.status) >= 4).length;
  const row = (p) => {
    const vid = p.parent_id && byId(p.parent_id), k = idx(p.status);
    return el('article', { class: 'mail' }, el('div', { class: 'mn' }, num(p.title) < 99 ? num(p.title) : '·'), el('div', {},
      el('button', { type: 'button', class: 't', onclick: () => openPiece(p) }, String(p.title).replace(/^Correo\s+\d+\s+—\s+/, '')),
      p.copy ? el('div', { class: 'subject' }, 'Asunto: ', el('b', {}, p.copy)) : '',
      el('div', { class: 'meta' }, el('span', { class: 'pill st' }, p.status), p.publish_on ? ` · sale el ${fmtDay(p.publish_on)}` : ' · sin fecha'),
      vid ? el('div', { class: 'meta' }, 'Anuncia: ', famBadge(vid), ' ', chip(vid.format), ' ', el('button', { type: 'button', class: 'linkish', onclick: () => openPiece(vid) }, vid.title), ` · ${vid.status}`,
        idx(vid.status) < 6 && k >= 4 ? el('span', { class: 'late' }, ' · el vídeo aún no está publicado') : '') : el('div', { class: 'meta' }, 'Sin vídeo enlazado'),
      p.my_task ? el('div', { class: 'task' + (late(p) ? ' late' : '') }, p.my_task, p.task_on ? ` · ${fmtDay(p.task_on)}` : '') : '',
      el('div', { class: 'mv' }, k > 0 ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => move(p, -1) }, `← ${meta.estados[k - 1]}`) : el('span'),
        k < meta.estados.length - 1 ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => move(p, 1) }, `${meta.estados[k + 1]} →`) : '')));
  };
  return el('div', { class: 'mails' },
    el('p', { class: 'muted' }, `Secuencia de correos del canal · ${list.length} correos · ${ready} listos para enviar o enviados. Ningún correo se envía desde aquí: se dejan en borrador en AVANIA Funnels y los revisas tú.`),
    list.length ? list.map(row) : el('p', {}, 'No hay correos con estos filtros.'));
}

// ───────── Mis tareas ─────────
function tasks() {
  const v = visible().filter((p) => p.my_task && ABIERTA(p));
  const dated = v.filter((p) => p.task_on).sort((a, b) => (a.task_on < b.task_on ? -1 : 1)), undated = v.filter((p) => !p.task_on);
  const row = (p) => {
    const next = siguiente(p), k = accion(p.my_task);
    return el('div', { class: `tr acc-${k}` }, el('div', { class: `when${p.task_on ? ` u-${urgency(p.task_on)}` : ''}` }, p.task_on ? (p.task_on === today() ? 'Hoy' : fmtDay(p.task_on)) : '—'),
      el('div', { class: 'grow' }, el('div', { class: 'what' }, el('span', { class: 'accpill' }, ACCIONES[k]), ' ', p.my_task),
        el('div', { class: 'meta' }, chip(p.format), ' ', el('button', { type: 'button', class: 'linkish', onclick: () => openPiece(p) }, p.title), ` · ${p.status}${p.publish_on ? ` · sale el ${fmtDay(p.publish_on)}` : ''}`)),
      next ? el('button', { type: 'button', class: 'btn ghost small', title: `Hecha: pasa la pieza a ${next}`, onclick: () => hecha(p) }, `Hecha → ${next}`) : '');
  };
  return el('div', { class: 'tasks' },
    el('h2', { class: 'group' }, `Con fecha (${dated.length})`), dated.map(row),
    undated.length ? [el('h2', { class: 'group' }, `Sin fecha (${undated.length})`), undated.map(row)] : '',
    el('p', { class: 'muted note' }, 'Cada pieza lleva la tarea de su paso: escribir, aprobar, grabar, editar, programar… Al marcarla como hecha, la pieza pasa al paso siguiente y le sale sola la tarea nueva (con su fecha, contando hacia atrás desde el día en que se publica).'));
}

// ───────── Cadenas: cada post y cada vídeo con lo que sale de él, unido con flechas ─────────
// Post (martes) → correo del artículo (miércoles) → microvídeo (viernes).
// Vídeo (jueves) → correo con el teaser (jueves) → shorts 1 a 5 (uno al día, al grabarlo).
const diaCorto = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Sin fecha');
const lunesDe = (d) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return iso(x); };
function cadenas() {
  const desde = addDays(today(), -14), v = new Set(visible().map((p) => p.id));
  const madres = [...FAM.values()].map((f) => f.madre)
    .filter((m) => (v.has(m.id) || piezas.some((x) => x.parent_id === m.id && v.has(x.id))) && m.status !== 'Idea' && m.publish_on && m.publish_on >= desde).sort(porFecha);
  const tarjeta = (p) => el('button', { type: 'button', class: `cad st-${PUBLICADA(p) ? 'pub' : p.status === 'Programado' ? 'prog' : 'wip'}`, style: `--c:${col(p.format)}`, onclick: () => openPiece(p) },
    el('span', { class: 'cadtop' }, redTag(p)),
    el('span', { class: 'caddia' }, diaCorto(p.publish_on)),
    el('span', { class: 'cadt' }, p.title),
    el('span', { class: 'cadst' }, PUBLICADA(p) ? '✓ Publicado' : p.status === 'Programado' ? '⏱ Programado' : p.status, p.my_task && ABIERTA(p) ? el('span', { class: `cadtask acc-${accion(p.my_task)}` }, ` · ${p.my_task}`) : ''));
  const falta = (txt, nota) => el('div', { class: 'cad falta' }, el('span', { class: 'cadt' }, txt), el('span', { class: 'cadst' }, nota));
  const flecha = () => el('span', { class: 'cadarrow', 'aria-hidden': 'true' }, '→');
  let semana = '';
  const filas = [];
  for (const m of madres) {
    const lun = lunesDe(m.publish_on);
    if (lun !== semana) { semana = lun; filas.push(el('h2', { class: 'group cadsem' }, `Semana del ${new Date(`${lun}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`)); }
    const hijas = piezas.filter((x) => x.parent_id === m.id).sort(porFecha);
    const nodos = [tarjeta(m)];
    const tiene = (f) => hijas.some((h) => h.format === f);
    for (const h of hijas) nodos.push(flecha(), tarjeta(h));
    if (m.format === 'Post LinkedIn' && !PUBLICADA(m)) {
      if (!tiene('Vídeo LinkedIn')) nodos.push(flecha(), falta('Falta el microvídeo', 'Se crea solo al aprobar el post'));
    }
    if (m.format === 'Vídeo largo') {
      if (!tiene('Correo') && !PUBLICADA(m)) nodos.push(flecha(), falta('Falta el correo con el teaser', 'Se crea solo al aprobar el vídeo'));
      if (!tiene('Short') && !PUBLICADA(m)) nodos.push(flecha(), falta('Shorts 1 a 5', 'Salen solos al pasar el vídeo a «Grabado»'));
    }
    const f = famOf(m);
    filas.push(el('div', { class: 'cadrow', style: `--fh:${f.hue}` }, el('div', { class: 'cadcode' }, el('span', { class: 'fam big', style: `--fh:${f.hue}` }, f.code)), el('div', { class: 'cadchain' }, nodos)));
  }
  return el('div', { class: 'cadenas' },
    el('p', { class: 'muted note' }, 'Cada post y cada vídeo con lo que sale de él. El código (L = post de LinkedIn, V = vídeo de YouTube) y su color se repiten en el calendario. Cada post de LinkedIn lleva su microvídeo (sin correo); cada vídeo de YouTube, su correo y sus shorts. Desde hace 2 semanas en adelante.'),
    filas.length ? filas : el('p', { class: 'muted' }, 'No hay posts ni vídeos con fecha con estos filtros.'));
}

// ───────── Ideas: el almacén ─────────
function ideas() {
  const v = visible().filter((p) => p.status === 'Idea').sort((a, b) => (a.created_at || a.title) < (b.created_at || b.title) ? 1 : -1);
  const titulo = el('input', { type: 'text', placeholder: '¿Qué vamos a hacer? Escribe la idea…', 'aria-label': 'Nueva idea', required: true });
  const formato = el('select', { 'aria-label': 'Formato' }, meta.formatos.map((x) => el('option', { value: x, selected: x === (st.formato || 'Post LinkedIn') }, x)));
  const canal = el('select', { 'aria-label': 'Canal' }, el('option', { value: '' }, 'Canal…'), meta.canales.map((x) => el('option', { value: x, selected: x === (st.canal || (formato.value.includes('LinkedIn') ? 'LinkedIn' : '')) }, x)));
  formato.addEventListener('change', () => { const c = formato.value.includes('LinkedIn') ? 'LinkedIn' : formato.value === 'Vídeo largo' || formato.value === 'Short' ? 'YouTube Avania Clinical' : formato.value === 'Correo' ? 'Email' : formato.value === 'Reel' ? 'Instagram' : ''; if (c && meta.canales.includes(c)) canal.value = c; });
  const add = async (e) => {
    e.preventDefault();
    if (!titulo.value.trim()) return;
    try {
      const r = await api('POST', '/api/contenidos/piezas', { title: titulo.value.trim(), status: 'Idea', format: formato.value, channel: canal.value || null });
      piezas.push(r.pieza); titulo.value = ''; draw(); toast('Idea guardada');
    } catch (er) { toast(er.message); }
  };
  const aprobar = async (p) => {
    let fecha = p.publish_on;
    if (!fecha) {
      fecha = await askText({ title: 'Aprobar la idea', label: '¿Qué día sale?', ok: 'Aprobar', type: 'date',
        hint: p.format === 'Post LinkedIn' ? 'Los posts salen los martes; de él saldrán solos el microvídeo (viernes) y el correo (miércoles).' : p.format === 'Vídeo largo' ? 'Los vídeos salen los jueves; al grabarlo saldrán solos 5 shorts y el correo.' : 'Pon la fecha de publicación.',
        save: async (x) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x).trim())) throw new Error('Escribe la fecha así: 2027-01-12'); return String(x).trim(); } });
      if (!fecha) return;
    }
    await patch(p, { status: 'Aprobada', publish_on: fecha }, `Aprobada: «${p.title.slice(0, 50)}»`);
  };
  return el('div', { class: 'ideas' },
    el('form', { class: 'card ideaform', onsubmit: add }, titulo, formato, canal, el('button', { class: 'btn' }, icon('mas'), 'Guardar idea')),
    el('p', { class: 'muted note' }, `${v.length} ${v.length === 1 ? 'idea' : 'ideas'} en el almacén. Al aprobar una idea se le pone fecha y entra en el calendario con su primera tarea.`),
    el('div', { class: 'idealist' }, v.length ? v.map((p) => el('div', { class: 'idea', style: `--c:${col(p.format)}` },
      el('div', { class: 'grow' }, el('button', { type: 'button', class: 'linkish t', onclick: () => openPiece(p) }, p.title),
        el('div', { class: 'meta' }, chip(p.format), p.channel ? ` · ${p.channel}` : '', p.publish_on ? ` · para el ${fmtDay(p.publish_on)}` : '')),
      el('button', { type: 'button', class: 'btn small', onclick: () => aprobar(p) }, 'Aprobar'))) : el('p', { class: 'muted' }, 'No hay ideas guardadas con estos filtros.')));
}

// ───────── Ficha de una pieza (crear y editar) ─────────
// Último «Tarea realizada» o «Publicado» de cada pieza, para poder deshacerlo desde la ficha.
const DESHACER = new Map();
function openPieceFull(p) {
  const isNew = !p;
  const v = p ? { ...p } : { status: 'Idea', format: st.formato || '', channel: st.canal || '', series: st.serie || '' };
  const f = {};
  const field = (key, label, input, wide) => { f[key] = input; input.id = `pz-${key}`; return el('div', { class: 'pf' + (wide ? ' wide' : '') }, el('label', { for: input.id }, label), input); };
  const inp = (key, type = 'text', attrs = {}) => el('input', { type, value: v[key] ?? '', ...attrs });
  const sel = (key, list, empty = '—') => el('select', {}, empty != null ? el('option', { value: '' }, empty) : '', list.map((o) => el('option', { value: o, selected: v[key] === o }, o)));
  const area = (key, rows = 3) => { const t = el('textarea', { rows }); t.value = v[key] ?? ''; return t; };
  // Desplegable con «+ Nuevo canal…» / «+ Nueva serie…» al final: lo crea y lo deja elegido.
  const NEW = '__nuevo__';
  const newable = (key, kind, list) => {
    const s = sel(key, list);
    const isCanal = kind === 'canal';
    s.append(el('option', { value: NEW }, isCanal ? '+ Nuevo canal…' : '+ Nueva serie…'));
    let prev = s.value;
    s.addEventListener('change', async () => {
      if (s.value !== NEW) { prev = s.value; return; }
      s.value = prev;
      const o = await askText({ title: isCanal ? 'Nuevo canal' : 'Nueva serie', label: 'Nombre', ok: 'Crear',
        hint: isCanal ? 'Por ejemplo: TikTok, YouTube Avania Clinical Shorts…' : 'Aparecerá para todas las piezas.',
        save: (name) => api('POST', '/api/contenidos/opciones', { kind, name }).then((r) => r.opcion) });
      if (!o) return;
      list.push(o.name);
      s.insertBefore(el('option', { value: o.name }, o.name), s.lastElementChild);
      s.value = prev = o.name;
      toast(`${isCanal ? 'Canal' : 'Serie'} «${o.name}» creado${isCanal ? '' : 'a'}. Guarda la ficha para asignarlo${isCanal ? '' : 'a'}.`);
    });
    return s;
  };
  const kids = p ? piezas.filter((x) => x.parent_id === p.id) : [];
  const madre = p?.parent_id ? byId(p.parent_id) : null;
  const err = el('div', { class: 'err', role: 'alert' });
  const hist = el('div', { class: 'hist muted' });
  const openLink = (input) => el('button', { type: 'button', class: 'btn ghost small', title: 'Abrir', 'aria-label': 'Abrir enlace', onclick: () => { const u = input.value.trim(); if (/^https:\/\//.test(u)) window.open(u, '_blank', 'noopener'); } }, icon('abrir'));
  const urlField = (key, label) => { const i = inp(key, 'url', { placeholder: 'https://…' }); f[key] = i; i.id = `pz-${key}`; return el('div', { class: 'pf wide' }, el('label', { for: i.id }, label), el('div', { class: 'row nowrap' }, i, openLink(i))); };
  const retention = inp('retention', 'number', { min: 0, max: 100, step: 0.1, value: v.retention != null ? Math.round(v.retention * 1000) / 10 : '' });

  const save = async (e) => {
    e.preventDefault(); err.textContent = '';
    const body = {};
    for (const [k, i] of Object.entries(f)) body[k] = i.value;
    body.retention = retention.value === '' ? null : Number(retention.value) / 100;
    if (!body.title.trim()) { err.textContent = 'Falta el título'; return; }
    try {
      if (isNew) {
        const r = await api('POST', '/api/contenidos/piezas', body);
        piezas.push(r.pieza);
        toast(r.notion?.ok ? 'Pieza creada y subida a Notion' : r.notion?.ok === false ? `Pieza creada. Notion no la ha aceptado: ${r.notion.error}` : 'Pieza creada');
      } else {
        const changed = {};
        for (const [k, val] of Object.entries(body)) if (String(val ?? '') !== String(p[k] ?? '')) changed[k] = val;
        if (Object.keys(changed).length && !(await patch(p, changed, 'Cambios guardados'))) return;
      }
      d.close(); draw();
    } catch (er) { err.textContent = er.message; }
  };
  // Lo que se ha tocado en la ficha y aún no se ha guardado (para no perderlo al marcar algo como hecho).
  const cambios = () => {
    const c = {};
    for (const [k, i] of Object.entries(f)) if (String(i.value ?? '') !== String(p[k] ?? '')) c[k] = i.value;
    const r = retention.value === '' ? null : Number(retention.value) / 100;
    if (String(r ?? '') !== String(p.retention ?? '')) c.retention = r;
    return c;
  };
  const marcar = async (status, msg, antes) => {
    const body = { ...cambios(), status };
    d.close();
    if (!(await patch(p, body, msg))) return;
    if (antes) DESHACER.set(p.id, antes); else DESHACER.delete(p.id);
    openPiece(byId(p.id) || p);
  };
  const hechos = () => {
    if (isNew) return '';
    const next = siguiente(p), pub = PUBLICADA(p), deshacer = DESHACER.get(p.id);
    const tarea = p.my_task && ABIERTA(p) && next && !pub;
    const fechaT = p.task_on ? (p.task_on > today() ? `para el ${fmtDay(p.task_on)}, se puede adelantar` : p.task_on === today() ? 'para hoy' : `atrasada desde el ${fmtDay(p.task_on)}`) : '';
    const sw = el('input', { type: 'checkbox', role: 'switch', checked: pub, 'aria-label': 'Publicado' });
    sw.addEventListener('change', () => (sw.checked
      ? marcar('Publicado', `«${p.title.slice(0, 50)}» marcada como publicada`, p.status)
      : marcar(deshacer && deshacer !== 'Publicado' ? deshacer : 'Programado', `«${p.title.slice(0, 50)}» ya no cuenta como publicada`, null)));
    return el('div', { class: 'hechos' },
      tarea ? el('div', { class: `hecho-t acc-${accion(p.my_task)}` },
        el('div', { class: 'grow' }, el('div', { class: 'hecho-k' }, 'Tarea'), el('b', {}, p.my_task), fechaT ? el('span', { class: 'muted' }, ` · ${fechaT}`) : ''),
        el('button', { type: 'button', class: 'btn', title: `Pasa la pieza de «${p.status}» a «${next}» y le pone la tarea siguiente`, onclick: () => marcar(next, `Hecho: «${p.my_task}». La pieza pasa a «${next}».`, p.status) }, '✓ Tarea realizada'))
        : el('div', { class: 'hecho-t vacia' }, el('div', { class: 'grow muted' }, pub ? 'Publicada: ya no quedan tareas.' : p.status === 'Programado' ? 'Programada: ya no quedan tareas; solo falta que salga.' : p.status === 'Idea' ? 'Es una idea: apruébala para que empiecen las tareas.' : 'Sin tarea pendiente.')),
      el('label', { class: `hecho-pub${pub ? ' on' : ''}` }, sw, el('span', {}, el('b', {}, 'Publicado'), el('span', { class: 'muted' }, pub ? ' · ya ha salido' : ' · actívalo cuando haya salido'))),
      deshacer && deshacer !== p.status ? el('button', { type: 'button', class: 'linkish hecho-undo', onclick: () => marcar(deshacer, `Deshecho: vuelve a «${deshacer}»`, null) }, `↶ Deshacer (volver a «${deshacer}»)`) : '');
  };
  const archive = async () => {
    if (!(await askConfirm({ title: 'Archivar la pieza', text: `«${p.title}» deja de verse aquí${p.notion_id ? ' y se manda a la papelera de Notion' : ''}. Se puede recuperar desde la papelera de Notion.`, ok: 'Archivar', danger: true }))) return;
    try { await api('DELETE', `/api/contenidos/piezas/${p.id}`); piezas = piezas.filter((x) => x.id !== p.id); piezas.forEach((x) => { if (x.parent_id === p.id) x.parent_id = null; }); d.close(); draw(); toast('Pieza archivada'); }
    catch (er) { toast(er.message); }
  };

  const card = el('form', { class: 'card piece', onsubmit: save },
    el('div', { class: 'row' }, el('h2', { class: 'grow' }, isNew ? 'Nueva pieza' : 'Ficha de la pieza'),
      p?.notion_id ? el('a', { class: 'btn ghost small', href: NOTION(p.notion_id), target: '_blank', rel: 'noopener' }, icon('abrir'), 'Notion') : '',
      el('button', { type: 'button', class: 'btn ghost small', 'aria-label': 'Cerrar', onclick: () => d.close() }, '✕')),
    hechos(),
    el('div', { class: 'pgrid' },
      field('title', 'Qué vamos a hacer', inp('title', 'text', { required: true, 'data-autofocus': '', placeholder: 'Por ejemplo: post sobre los presupuestos que se quedan en el cajón' }), true),
      field('status', 'Estado', sel('status', meta.estados, null)),
      field('format', 'Formato', sel('format', meta.formatos)),
      field('channel', 'Canal', newable('channel', 'canal', meta.canales)),
      field('publish_on', 'Fecha de publicación', inp('publish_on', 'date')),
      field('my_task', 'Tarea', inp('my_task', 'text', { placeholder: 'Se pone sola según el estado; si la escribes tú, se respeta' }), true),
      field('task_on', 'Fecha de la tarea', inp('task_on', 'date')),
      field('copy', v.format === 'Correo' ? 'Asunto o texto del correo' : 'Copy (texto de la publicación)', area('copy', 5), true),
      el('div', { class: 'pf wide' }, el('label', {}, 'Notion'), p?.notion_id
        ? el('a', { href: NOTION(p.notion_id), target: '_blank', rel: 'noopener' }, icon('abrir'), ' Abrir la página en Notion')
        : el('span', { class: 'muted' }, meta.notion?.has_token ? 'Se crea en Notion al guardar.' : 'Notion sin conectar.'))),
    el('details', { class: 'results', open: v.result || v.views != null || v.published_url ? true : null }, el('summary', {}, 'Resultados'),
      el('div', { class: 'pgrid' },
        urlField('published_url', 'Enlace publicado'),
        field('result', 'Resultado', sel('result', meta.resultados)),
        field('views', 'Vistas', inp('views', 'number', { min: 0 })),
        field('interactions', 'Interacciones', inp('interactions', 'number', { min: 0 })),
        field('contacts', 'Contactos generados', inp('contacts', 'number', { min: 0 })),
        el('div', { class: 'pf' }, el('label', { for: 'pz-ret' }, 'Retención (%)'), Object.assign(retention, { id: 'pz-ret' })),
        field('result_notes', 'Notas de resultado', area('result_notes', 2), true))),
    madre ? el('div', { class: 'kids' }, el('h3', {}, v.format === 'Correo' ? 'Este correo anuncia' : 'Sale de'),
      el('button', { type: 'button', class: 'ev wrap', style: `--c:${col(madre.format)}`, onclick: () => { d.close(); openPiece(madre); } }, famBadge(madre), ' ', el('b', {}, madre.format), ' ', madre.title, madre.publish_on ? ` · ${diaCorto(madre.publish_on)}` : '')) : '',
    kids.length ? el('div', { class: 'kids' }, el('h3', {}, `Salen de esta pieza (${kids.length})`),
      kids.sort(porFecha).map((x) => el('button', { type: 'button', class: 'ev wrap', style: `--c:${col(x.format)}`, onclick: () => { d.close(); openPiece(x); } }, famBadge(x), ' ', el('b', {}, x.format), ' ', x.title, x.publish_on ? ` · ${diaCorto(x.publish_on)}` : ''))) : '',
    p ? el('details', { class: 'histbox', ontoggle: async (e) => { if (!e.target.open || hist.dataset.ok) return; hist.dataset.ok = '1'; try { const { historial } = await api('GET', `/api/contenidos/piezas/${p.id}/historial`); hist.replaceChildren(...(historial.length ? historial.map((h) => el('div', {}, `${new Date(h.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${h.who} · ${h.what}`)) : [el('div', {}, 'Sin cambios hechos desde aquí todavía.')])); } catch (er) { hist.textContent = er.message; } } },
      el('summary', {}, 'Historial'), hist) : '',
    err,
    el('div', { class: 'row end', style: 'margin-top:14px' },
      p ? el('button', { type: 'button', class: 'btn danger', onclick: archive }, 'Archivar') : '', el('span', { class: 'grow' }),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'btn' }, isNew ? 'Crear pieza' : 'Guardar')));
  const d = openModal(card, { label: isNew ? 'Nueva pieza' : p.title, cls: 'wide-modal' });
}
