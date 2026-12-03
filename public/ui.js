// Piezas comunes de la interfaz (las mismas que en Avania Space): crear elementos, llamar a la API, avisos, ventanas e iconos.
export const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = !!v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
};

export async function api(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let j = {};
  try { j = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Error'), { status: r.status, code: j.code });
  return j;
}

export function toast(msg, ms = 4000) {
  let t = document.querySelector('.toast');
  if (!t) { t = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, ms);
}

const stack = [];
export function openModal(card, { label, onClose, cls = '' } = {}) {
  const prev = document.activeElement;
  const m = el('div', { class: ('modal ' + cls).trim() }, card);
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.tabIndex = -1;
  if (label) card.setAttribute('aria-label', label);
  const tabbables = () => [...card.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')].filter((x) => x.offsetParent !== null);
  const token = {};
  const onKey = (e) => {
    if (stack[stack.length - 1] !== token) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = tabbables(); if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  let done = false;
  function close(v) {
    if (done) return; done = true;
    document.removeEventListener('keydown', onKey, true);
    stack.splice(stack.indexOf(token), 1); m.remove();
    try { prev?.focus?.(); } catch { /* sin foco previo */ }
    onClose?.(v);
  }
  m.addEventListener('mousedown', (e) => { if (e.target === m) close(); });
  stack.push(token); document.addEventListener('keydown', onKey, true);
  document.body.append(m);
  (card.querySelector('[data-autofocus]') || tabbables()[0] || card).focus();
  return { close, el: m };
}

export function askConfirm({ title, text = '', ok = 'Aceptar', danger = false }) {
  return new Promise((resolve) => {
    const card = el('div', { class: 'card' }, el('h2', {}, title), text ? el('p', { class: 'muted' }, text) : '',
      el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close(false) }, 'Cancelar'),
        el('button', { type: 'button', class: danger ? 'btn danger' : 'btn', onclick: () => d.close(true) }, ok)));
    const d = openModal(card, { label: title, onClose: (v) => resolve(Boolean(v)) });
  });
}

// Pide un texto. `save(texto)` se ejecuta al aceptar: si lanza un error, se enseña en la ventana y no se cierra.
// Devuelve lo que devuelva `save` (o null si se cancela).
export function askText({ title, label, value = '', ok = 'Guardar', hint = '', save, type = 'text' }) {
  return new Promise((resolve) => {
    const input = el('input', { id: 'ask-text', type, value, autocomplete: 'off', 'data-autofocus': '', maxlength: 100 });
    const err = el('div', { class: 'err', role: 'alert' });
    let result = null;
    const card = el('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const t = input.value.trim(); if (!t) { err.textContent = 'Escribe algo'; return; }
      try { result = save ? await save(t) : t; d.close(); } catch (er) { err.textContent = er.message; }
    } },
    el('h2', {}, title), el('label', { for: 'ask-text' }, label), input, hint ? el('div', { class: 'muted hint' }, hint) : '', err,
    el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'btn' }, ok)));
    const d = openModal(card, { label: title, onClose: () => resolve(result) });
    input.select();
  });
}

// Iconos de línea 24×24 (18 px, trazo 1,6), como en el resto de aplicaciones.
const ICONS = {
  inicio: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  contenidos: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h7"/>',
  estadisticas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  reply: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M11 8l-3 3 3 3M8 11h5a3 3 0 0 1 3 3"/>',
  tablero: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  correo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  tareas: '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  equipo: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .6 3.2 2.3 3.5 5.2"/>',
  ajustes: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  salir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4"/>',
  abrir: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
export function icon(k) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[k] || '';
  return s;
}

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// «10 dic» (o «10 dic 27» si es de otro año).
export function fmtDay(s) {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${Number(d)} ${MES[Number(m) - 1]}${y !== today().slice(0, 4) ? ` ${y.slice(2)}` : ''}`;
}
