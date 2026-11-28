// Administración: usuarios del equipo y ajustes (conexión con Notion).
import { el, api, toast, openModal, askConfirm } from './ui.js';

const ROLE = { super_admin: 'Superadministrador', admin: 'Administrador', member: 'Miembro' };

function showTemp(email, temp) {
  const card = el('div', { class: 'card' }, el('h2', {}, 'Contraseña temporal'),
    el('p', { class: 'muted' }, `Pásale a ${email} esta contraseña por un canal privado. La cambiará al entrar.`),
    el('div', { class: 'row nowrap' }, el('code', { class: 'temp grow' }, temp),
      el('button', { type: 'button', class: 'btn ghost small', onclick: async () => { try { await navigator.clipboard.writeText(temp); toast('Copiada'); } catch { toast('No se ha podido copiar'); } } }, 'Copiar')),
    el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Hecho')));
  const d = openModal(card, { label: 'Contraseña temporal' });
}

export async function usuariosView(ctx) {
  const box = el('div');
  const draw = async () => {
    const { usuarios } = await api('GET', '/api/usuarios');
    const roleSel = (u) => el('select', { 'aria-label': `Rol de ${u.email}`, disabled: u.id === ctx.me.id || (u.role === 'super_admin' && ctx.me.role !== 'super_admin'),
      onchange: async (e) => { try { await api('PATCH', `/api/usuarios/${u.id}`, { role: e.target.value }); toast('Rol cambiado'); } catch (er) { toast(er.message); draw(); } } },
    Object.entries(ROLE).filter(([k]) => k !== 'super_admin' || ctx.me.role === 'super_admin' || u.role === 'super_admin').map(([k, t]) => el('option', { value: k, selected: u.role === k }, t)));
    box.replaceChildren(el('div', { class: 'card tablecard' }, el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, 'Persona'), el('th', {}, 'Rol'), el('th', {}, 'Estado'), el('th', {}, ''))),
      el('tbody', {}, usuarios.map((u) => el('tr', { class: u.active ? '' : 'off' },
        el('td', { 'data-l': 'Persona' }, el('b', {}, u.name || u.email), el('div', { class: 'muted' }, u.email)),
        el('td', { 'data-l': 'Rol' }, roleSel(u)),
        el('td', { 'data-l': 'Estado' }, !u.active ? el('span', { class: 'pill bad' }, 'Desactivado') : u.must_change_password ? el('span', { class: 'pill warn' }, 'Sin entrar todavía') : el('span', { class: 'pill' }, 'Activo')),
        el('td', { class: 'acts' }, u.id === ctx.me.id ? el('span', { class: 'muted' }, 'Tú') : [
          el('button', { type: 'button', class: 'btn ghost small', onclick: async () => { if (!(await askConfirm({ title: 'Nueva contraseña temporal', text: `${u.email} tendrá que entrar con ella y elegir otra. Se cierran sus sesiones abiertas.`, ok: 'Generar' }))) return; try { const r = await api('PATCH', `/api/usuarios/${u.id}`, { reset_password: true }); showTemp(u.email, r.temporal); draw(); } catch (er) { toast(er.message); } } }, 'Nueva contraseña'),
          el('button', { type: 'button', class: 'btn ghost small', onclick: async () => { try { await api('PATCH', `/api/usuarios/${u.id}`, { active: !u.active }); draw(); } catch (er) { toast(er.message); } } }, u.active ? 'Desactivar' : 'Activar')])))))));
  };
  const add = () => {
    const email = el('input', { id: 'nu-email', type: 'email', required: true, 'data-autofocus': '' });
    const name = el('input', { id: 'nu-name' });
    const role = el('select', { id: 'nu-role' }, el('option', { value: 'member' }, 'Miembro'), el('option', { value: 'admin' }, 'Administrador'));
    const err = el('div', { class: 'err', role: 'alert' });
    const card = el('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); try { const r = await api('POST', '/api/usuarios', { email: email.value, name: name.value, role: role.value }); d.close(); showTemp(email.value, r.temporal); draw(); } catch (er) { err.textContent = er.message; } } },
      el('h2', {}, 'Nuevo usuario'), el('label', { for: 'nu-email' }, 'Correo'), email, el('label', { for: 'nu-name' }, 'Nombre'), name, el('label', { for: 'nu-role' }, 'Rol'), role, err,
      el('div', { class: 'row end', style: 'margin-top:14px' }, el('button', { type: 'button', class: 'btn ghost', onclick: () => d.close() }, 'Cancelar'), el('button', { class: 'btn' }, 'Crear')));
    const d = openModal(card, { label: 'Nuevo usuario' });
  };
  await draw();
  return [el('div', { class: 'pagehead' }, el('h1', { class: 'grow' }, 'Usuarios'), el('button', { type: 'button', class: 'btn', onclick: add }, 'Nuevo usuario')),
    el('p', { class: 'muted' }, 'Personas del equipo que entran en Avania Marketing. Los administradores ven también esta pantalla y los Ajustes.'), box];
}

export async function ajustesView() {
  const box = el('div');
  const draw = async () => {
    const { notion } = await api('GET', '/api/ajustes/notion');
    const token = el('input', { id: 'nt-token', type: 'password', autocomplete: 'off', placeholder: notion.has_token ? 'Guardada (escribe otra para cambiarla)' : 'ntn_…' });
    const ds = el('input', { id: 'nt-ds', value: notion.data_source_id });
    const msg = el('div', { class: 'saved', role: 'status' });
    const save = async (e) => {
      e.preventDefault(); msg.className = 'saved'; msg.textContent = 'Guardando…';
      try {
        await api('PUT', '/api/ajustes/notion', { data_source_id: ds.value, ...(token.value.trim() ? { token: token.value.trim() } : {}) });
        token.value = '';
        const t = await api('POST', '/api/ajustes/notion/probar');
        msg.className = 'saved ok'; msg.textContent = `Conectado con «${t.title}».`;
        setTimeout(draw, 1500);
      } catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const r = notion.last_result;
    box.replaceChildren(el('form', { class: 'card settings', onsubmit: save },
      el('div', { class: 'row' }, el('h2', { class: 'grow', style: 'margin:0' }, 'Notion'), notion.has_token ? el('span', { class: 'pill' }, 'Conectado') : el('span', { class: 'pill warn' }, 'Sin conectar')),
      el('p', { class: 'muted' }, 'Contenidos guarda todo en la base de datos del servidor. Con Notion conectado, cada cambio hecho aquí se sube a la base «Calendario de contenidos» y cada 10 minutos se traen los cambios hechos en Notion.'),
      el('ol', { class: 'steps muted' },
        el('li', {}, 'En Notion: Ajustes → Conexiones → Desarrollar integraciones → Nueva integración interna. Copia la clave secreta (empieza por ntn_).'),
        el('li', {}, 'Abre la base «Calendario de contenidos» → ⋯ → Conexiones → añade esa integración.'),
        el('li', {}, 'Pega aquí la clave y guarda. Se guarda cifrada y no se vuelve a enseñar.')),
      el('label', { for: 'nt-token' }, 'Clave de la integración'), token,
      el('label', { for: 'nt-ds' }, 'Identificador de la base (data source)'), ds,
      notion.last_sync ? el('p', { class: 'muted' }, `Última sincronización: ${new Date(notion.last_sync).toLocaleString('es-ES')}${notion.last_error ? ` · falló: ${notion.last_error}` : r ? ` · ${r.nuevas} nuevas, ${r.actualizadas} actualizadas, ${r.archivadas} archivadas` : ''}`) : '',
      msg,
      el('div', { class: 'row end' },
        notion.has_token ? el('button', { type: 'button', class: 'btn ghost danger', onclick: async () => { if (!(await askConfirm({ title: 'Desconectar Notion', text: 'Los datos se quedan aquí. Los cambios dejan de subirse a Notion hasta que vuelvas a pegar la clave.', ok: 'Desconectar', danger: true }))) return; await api('PUT', '/api/ajustes/notion', { token: '' }); draw(); } }, 'Desconectar') : '',
        el('button', { class: 'btn' }, 'Guardar y probar'))));
  };
  await draw();
  return [el('div', { class: 'pagehead' }, el('h1', {}, 'Ajustes')), box];
}
