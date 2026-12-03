// Avania Marketing: entrada, menú lateral (igual que Space y Setex) y rutas. Cada aplicación vive en su propio archivo.
import { el, api, toast, openModal, icon } from './ui.js';
import * as contenidos from './contenidos.js';
import * as estadisticas from './estadisticas.js';
import { usuariosView, ajustesView } from './admin.js';

const app = document.getElementById('app');
let me = null;
const ROLE = { super_admin: 'Superadministrador', admin: 'Administrador', member: 'Miembro' };
const isAdmin = () => me && (me.role === 'super_admin' || me.role === 'admin');

// ───────── Preferencias (tema y color), como en Space ─────────
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function applyPrefs(p = {}) {
  const root = document.documentElement;
  if (p.theme === 'light' || p.theme === 'dark') root.dataset.theme = p.theme; else delete root.dataset.theme;
  for (const k of ['--accent', '--accent-ink', '--soft']) root.style.removeProperty(k);
  if (/^#[0-9a-f]{6}$/i.test(p.accent || '')) {
    root.style.setProperty('--accent', p.accent);
    root.style.setProperty('--accent-ink', lum(p.accent) > 0.5 ? '#101828' : '#ffffff');
    root.style.setProperty('--soft', `color-mix(in srgb, ${p.accent} 10%, var(--panel))`);
  }
  try { localStorage.setItem('avania-marketing-prefs', JSON.stringify(p)); } catch { /* sin almacenamiento */ }
}
try { applyPrefs(JSON.parse(localStorage.getItem('avania-marketing-prefs') || '{}')); } catch { /* sin preferencias */ }

async function boot() {
  try { me = (await api('GET', '/api/me')).user; } catch { return loginView(); }
  if (me.must_change_password) return passwordView(true);
  applyPrefs(me.prefs);
  shell();
  if (!location.hash || location.hash === '#/') location.replace('#/inicio');
  route();
}
window.addEventListener('hashchange', () => me && !me.must_change_password && route());

function brand() {
  return el('span', { class: 'brand' }, el('img', { class: 'logo-light', src: '/brand/avania-light.png', alt: 'Avania', width: 67, height: 24 }),
    el('img', { class: 'logo-dark', src: '/brand/avania-dark.png', alt: 'Avania', width: 67, height: 24 }), el('b', {}, 'MARKETING'));
}

function loginView() {
  const err = el('div', { class: 'err', role: 'alert' });
  const email = el('input', { id: 'login-email', name: 'email', type: 'email', autocomplete: 'username', spellcheck: 'false', required: true });
  const pw = el('input', { id: 'login-pw', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const go = async (e) => {
    e.preventDefault(); err.textContent = '';
    try { await api('POST', '/api/login', { email: email.value, password: pw.value }); boot(); } catch (er) { err.textContent = er.message; }
  };
  app.replaceChildren(el('div', { class: 'center' }, el('form', { class: 'card', onsubmit: go },
    brand(), el('h1', { style: 'margin-top:14px' }, 'Acceso del equipo'),
    el('label', { for: 'login-email' }, 'Correo'), email, el('label', { for: 'login-pw' }, 'Contraseña'), pw, err,
    el('button', { class: 'btn', style: 'width:100%;margin-top:12px' }, 'Entrar'))));
}

function passwordView(forced) {
  const err = el('div', { class: 'err', role: 'alert' });
  const cur = el('input', { id: 'pw-cur', type: 'password', autocomplete: 'current-password', required: true });
  const n1 = el('input', { id: 'pw-new', type: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
  const n2 = el('input', { id: 'pw-new2', type: 'password', autocomplete: 'new-password', required: true, minlength: 12 });
  const go = async (e) => {
    e.preventDefault(); err.textContent = '';
    if (n1.value !== n2.value) { err.textContent = 'Las contraseñas no coinciden'; return; }
    try { await api('POST', '/api/password', { current: cur.value, next: n1.value }); toast('Contraseña cambiada'); forced ? boot() : (location.hash = '#/inicio'); }
    catch (er) { err.textContent = er.message; }
  };
  const fld = (label, input, hint) => el('div', { class: 'pwfield' }, el('label', { for: input.id }, label), input, hint ? el('div', { class: 'muted pwhint' }, hint) : '');
  const card = el('form', { class: 'card pwform', onsubmit: go },
    forced ? brand() : '', el('h2', { style: forced ? 'margin-top:14px' : 'margin-top:0' }, forced ? 'Elige tu contraseña' : 'Cambiar contraseña'),
    forced ? el('p', { class: 'muted' }, 'La que te dimos era temporal. Usa al menos 12 caracteres.') : '',
    fld(forced ? 'Contraseña temporal' : 'Contraseña actual', cur), fld('Nueva contraseña', n1, 'Mínimo 12 caracteres.'), fld('Repite la nueva contraseña', n2),
    err, el('button', { class: 'btn', style: 'margin-top:6px' }, 'Guardar contraseña'));
  if (forced) app.replaceChildren(el('div', { class: 'center' }, card));
  else return card;
}

// ───────── Mi perfil ─────────
const PALETA = ['#0f766e', '#1d4ed8', '#6d28d9', '#be185d', '#b42318', '#b45309', '#4d7c0f', '#0e7490', '#344054'];
function openProfile() {
  const save = async (body) => { try { const r = await api('PUT', '/api/me/prefs', body); me.prefs = r.prefs; applyPrefs(me.prefs); } catch (e) { toast(e.message); } };
  const theme = me.prefs?.theme || 'auto';
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Apariencia' }, [['light', 'Claro'], ['dark', 'Oscuro'], ['auto', 'Automático']].map(([v, t]) =>
    el('button', { type: 'button', 'aria-pressed': String(theme === v), class: theme === v ? 'on' : '', onclick: async (e) => { seg.querySelectorAll('button').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-pressed', 'true'); await save({ theme: v }); } }, t)));
  const sw = PALETA.map((c) => el('button', { type: 'button', class: 'swatch', style: `--c:${c}`, title: c, 'aria-label': `Color ${c}`, onclick: async () => { await save({ accent: c }); mark(); } }));
  const mark = () => sw.forEach((b, i) => b.classList.toggle('on', (me.prefs?.accent || '#0f766e').toLowerCase() === PALETA[i]));
  mark();
  const nameIn = el('input', { id: 'perfil-nombre', autocomplete: 'name', value: me.name || '', placeholder: 'Tu nombre…', onchange: async (e) => { const n = e.target.value.trim(); if (!n) return; await save({ name: n }); me.name = n; shell(); route(); toast('Nombre guardado'); } });
  const card = el('div', { class: 'card profile' },
    el('div', { class: 'row', style: 'margin-bottom:6px' }, el('span', { class: 'av avbig' }, (me.name || me.email)[0].toUpperCase()),
      el('div', { class: 'grow' }, el('h2', { style: 'margin:0' }, me.name || me.email), el('span', { class: 'muted' }, ROLE[me.role])),
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => d.close(), 'aria-label': 'Cerrar' }, '✕')),
    el('label', { for: 'perfil-nombre' }, 'Nombre'), nameIn,
    el('label', {}, 'Correo electrónico'), el('div', { class: 'ro' }, me.email),
    el('h3', {}, 'Apariencia'), seg,
    el('h3', {}, 'Color'), el('div', { class: 'row swatches' }, sw, el('button', { type: 'button', class: 'btn ghost small', onclick: async () => { await save({ accent: null }); mark(); } }, 'Restablecer')),
    el('div', { class: 'row end', style: 'margin-top:16px' }, el('a', { class: 'btn ghost', href: '#/contrasena', onclick: () => d.close() }, 'Cambiar contraseña'), el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Listo')));
  const d = openModal(card, { label: 'Mi perfil', cls: 'profile-modal' });
}

// ───────── Menú lateral ─────────
const view = el('main', { id: 'main', tabindex: '-1' });
function shell() {
  const link = (h, k, t) => el('a', { class: 'av-nav', href: h, 'data-h': h }, k ? icon(k) : '', el('span', {}, t));
  const side = el('aside', { class: 'av-side' },
    brand(),
    el('button', { type: 'button', class: 'av-acct', title: 'Mi perfil', 'aria-haspopup': 'dialog', onclick: openProfile },
      el('span', { class: 'av' }, (me.name || me.email)[0].toUpperCase()), el('span', { class: 'txt' }, el('b', {}, me.name || me.email), el('span', {}, ROLE[me.role]))),
    el('nav', { class: 'main-nav', 'aria-label': 'Aplicaciones' },
      link('#/inicio', 'inicio', 'Inicio'),
      el('div', { class: 'av-group' }, 'Aplicaciones'),
      link('#/contenidos/calendario', 'contenidos', 'Contenidos'),
      el('div', { class: 'av-sub', 'data-of': 'contenidos' },
        link('#/contenidos/calendario', '', 'Calendario'), link('#/contenidos/cadenas', '', 'Cadenas'), link('#/contenidos/ideas', '', 'Ideas'), link('#/contenidos/tablero', '', 'Tablero'),
        link('#/contenidos/tareas', '', 'Tareas'), link('#/contenidos/correos', '', 'Correos')),
      link('#/estadisticas', 'estadisticas', 'Estadísticas'),
      // Avania Reply es otra web (reply.goavania.com): se abre en una pestaña nueva.
      el('a', { class: 'av-nav', href: 'https://reply.goavania.com/dashboard', target: '_blank', rel: 'noopener', title: 'Abrir Avania Reply en una pestaña nueva' }, icon('reply'), el('span', {}, 'Avania Reply'), el('span', { class: 'ext', 'aria-hidden': 'true' }, '↗'))),
    el('span', { class: 'av-grow' }),
    el('div', { class: 'av-foot' },
      isAdmin() ? el('nav', { class: 'main-nav', 'aria-label': 'Administración' }, el('div', { class: 'av-cap' }, 'Administración'),
        link('#/usuarios', 'equipo', 'Usuarios'), link('#/ajustes', 'ajustes', 'Ajustes')) : '',
      el('a', { class: 'av-nav out', href: '#/', onclick: async (e) => { e.preventDefault(); await api('POST', '/api/logout'); me = null; document.body.classList.remove('av-open'); loginView(); } }, icon('salir'), el('span', {}, 'Salir'))));
  const skip = el('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); view.focus(); } }, 'Saltar al contenido');
  app.replaceChildren(skip, el('div', { class: 'av-app' }, side, el('div', { class: 'av-content' },
    el('header', { class: 'av-top' }, el('button', { class: 'btn ghost small', 'aria-label': 'Menú', onclick: () => document.body.classList.toggle('av-open') }, '☰'), brand()), view),
  el('div', { class: 'av-scrim', 'aria-hidden': 'true', onclick: () => document.body.classList.remove('av-open') })));
}
// Número junto a «Contenidos» en el menú: tareas atrasadas (rojo) o para hoy (naranja).
async function navBadge() {
  try {
    const a = await api('GET', '/api/contenidos/avisos');
    const nav = document.querySelector('.av-side .main-nav > .av-nav[data-h="#/contenidos/calendario"]');
    if (!nav) return;
    nav.querySelector('.navbadge')?.remove();
    const n = a.atrasadas.length + a.hoy.length;
    if (n) nav.append(el('span', { class: `navbadge${a.atrasadas.length ? '' : ' soft'}`, title: `${a.atrasadas.length} atrasadas · ${a.hoy.length} para hoy`, 'aria-label': `${n} tareas atrasadas o para hoy` }, String(n)));
  } catch { /* sin avisos */ }
}
function markNav() {
  const h = location.hash;
  document.querySelectorAll('.av-side .av-nav[data-h]').forEach((a) => {
    const top = !a.closest('.av-sub');
    const on = top && a.dataset.h.startsWith('#/contenidos') ? h.startsWith('#/contenidos') : (a.dataset.h === h || (top && h.startsWith(a.dataset.h + '/')));
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const sub = document.querySelector('.av-sub[data-of="contenidos"]');
  if (sub) sub.hidden = !h.startsWith('#/contenidos');
}

// ───────── Portada: las aplicaciones ─────────
async function inicioView() {
  const [{ apps }, av] = await Promise.all([api('GET', '/api/apps'), api('GET', '/api/contenidos/avisos').catch(() => null)]);
  const hora = new Date().getHours();
  const fmt = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  const line = (p, cls, when) => el('li', { class: cls }, el('span', { class: 'aw' }, when), el('a', { href: '#/contenidos/tareas' }, p.my_task), el('span', { class: 'muted' }, ` · ${p.title}`));
  const pub = (p) => el('li', {}, el('span', { class: 'aw' }, p.publish_on === av.today ? 'Hoy' : fmt(p.publish_on)), el('a', { href: '#/contenidos/calendario' }, `Se publica: ${p.title}`), el('span', { class: 'muted' }, ` · ${p.format || ''} · ${p.status}`));
  const hayTareas = av && (av.atrasadas.length || av.hoy.length || av.proximas.length);
  const avisos = av ? el('div', { class: `avisos home${av.atrasadas.length || av.hoy.length ? ' urgent' : ''}` },
    el('div', { class: 'row' }, el('b', { class: 'grow' }, hayTareas ? 'Tus tareas de Contenidos' : 'Sin tareas para hoy ni para los próximos 2 días'), el('a', { class: 'btn ghost small', href: '#/contenidos/calendario' }, 'Ver calendario')),
    (hayTareas || av.salen.length) ? el('ul', {}, av.atrasadas.map((p) => line(p, 'u-atrasada', fmt(p.task_on))), av.hoy.map((p) => line(p, 'u-hoy', 'Hoy')), av.proximas.map((p) => line(p, 'u-pronto', fmt(p.task_on))), av.salen.map(pub)) : '') : '';
  return [
    el('div', { class: 'pagehead' }, el('h1', {}, `${hora < 14 ? 'Buenos días' : hora < 21 ? 'Buenas tardes' : 'Buenas noches'}${me.name ? `, ${me.name.split(' ')[0]}` : ''}`)),
    el('p', { class: 'muted' }, 'Las aplicaciones de marketing de AVANIA, en un solo sitio.'),
    avisos,
    el('div', { class: 'appgrid' }, apps.map((a) => el('a', { class: 'card appcard', href: a.url || (a.slug === 'contenidos' ? '#/contenidos/calendario' : `#/${a.slug}`), ...(a.url && { target: '_blank', rel: 'noopener' }) },
      el('span', { class: 'appic' }, icon(a.slug)), el('b', {}, a.name, a.url ? el('span', { class: 'ext', 'aria-hidden': 'true' }, ' ↗') : ''), el('span', { class: 'muted' }, a.description))),
    el('div', { class: 'card appcard soon', 'aria-disabled': 'true' }, el('span', { class: 'appic' }, icon('mas')), el('b', {}, 'Próximas aplicaciones'), el('span', { class: 'muted' }, 'Aquí irán apareciendo las siguientes.'))),
  ];
}

async function route() {
  document.body.classList.remove('av-open');
  markNav();
  navBadge();
  const [, a, b] = location.hash.split('/');
  const ctx = { me, isAdmin: isAdmin() };
  try {
    let nodes;
    if (a === 'inicio') nodes = await inicioView();
    else if (a === 'contenidos') nodes = await contenidos.render(b || 'tablero', ctx);
    else if (a === 'estadisticas') nodes = await estadisticas.render(ctx);
    else if (a === 'usuarios' && isAdmin()) nodes = await usuariosView(ctx);
    else if (a === 'ajustes' && isAdmin()) nodes = await ajustesView(ctx, b);
    else if (a === 'contrasena') nodes = [el('div', { class: 'narrow' }, passwordView(false))];
    else { location.replace('#/inicio'); return; }
    view.replaceChildren(...[nodes].flat());
    document.title = `${document.querySelector('main h1')?.textContent || 'Inicio'} · Avania Marketing`;
  } catch (e) {
    if (e.status === 401) { me = null; return loginView(); }
    view.replaceChildren(el('div', { class: 'card' }, el('h2', {}, 'No se ha podido cargar'), el('p', { class: 'muted' }, e.message)));
  }
}

boot();
