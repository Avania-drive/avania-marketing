// Administración: usuarios del equipo y ajustes (conexión con Notion).
import { el, api, toast, openModal, askConfirm, askText, icon } from './ui.js';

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

// Canales y series de Contenidos: añadir, cambiar el nombre y borrar (si ninguna pieza lo usa).
async function opcionesCard() {
  const box = el('div', { class: 'card settings opts' });
  const draw = async () => {
    const { opciones } = await api('GET', '/api/contenidos/opciones');
    const block = (kind, title, one) => {
      const list = opciones.filter((o) => o.kind === kind);
      const add = async () => {
        const o = await askText({ title: `Nuevo ${one === 'canal' ? 'canal' : 'serie'}`.replace('Nuevo serie', 'Nueva serie'), label: 'Nombre', ok: 'Añadir', save: (name) => api('POST', '/api/contenidos/opciones', { kind, name }) });
        if (o) { toast('Añadido'); draw(); }
      };
      return el('section', { class: 'optblock' },
        el('div', { class: 'row' }, el('h3', { class: 'grow' }, `${title} (${list.length})`), el('button', { type: 'button', class: 'btn ghost small', onclick: add }, icon('mas'), kind === 'canal' ? 'Añadir canal' : 'Añadir serie')),
        el('ul', { class: 'optlist' }, list.map((o) => el('li', {},
          el('span', { class: 'grow' }, o.name), el('span', { class: 'muted uses' }, o.uses ? `${o.uses} pieza${o.uses > 1 ? 's' : ''}` : 'sin piezas'),
          el('button', { type: 'button', class: 'btn ghost small', onclick: async () => {
            const r = await askText({ title: 'Cambiar nombre', label: 'Nombre', value: o.name, ok: 'Guardar',
              hint: o.uses ? `Se cambia también en las ${o.uses} piezas que lo usan.` : '', save: (name) => api('PATCH', `/api/contenidos/opciones/${o.id}`, { name }) });
            if (r) { toast(r.piezas ? `Nombre cambiado en ${r.piezas} pieza${r.piezas > 1 ? 's' : ''}` : 'Nombre cambiado'); draw(); }
          } }, 'Cambiar nombre'),
          el('button', { type: 'button', class: 'btn ghost small danger', disabled: o.uses > 0, title: o.uses ? 'No se puede borrar mientras lo usen piezas' : 'Borrar', onclick: async () => {
            if (!(await askConfirm({ title: `Borrar «${o.name}»`, text: 'Deja de aparecer en los desplegables.', ok: 'Borrar', danger: true }))) return;
            try { await api('DELETE', `/api/contenidos/opciones/${o.id}`); toast('Borrado'); draw(); } catch (er) { toast(er.message); }
          } }, 'Borrar')))));
    };
    box.replaceChildren(el('h2', { style: 'margin:0' }, 'Canales y series'),
      el('p', { class: 'muted' }, 'Las opciones de los desplegables de Contenidos. También se pueden crear desde la ficha de una pieza (al final del desplegable). Solo se borra lo que no usa ninguna pieza.'),
      block('canal', 'Canales', 'canal'), block('serie', 'Series', 'serie'));
  };
  await draw();
  return box;
}

// Correo de cada mañana con las tareas de Contenidos.
async function resumenCard() {
  const box = el('form', { class: 'card settings' });
  const draw = async () => {
    const { resumen: r, asunto_de_hoy } = await api('GET', '/api/ajustes/resumen');
    const activo = el('input', { type: 'checkbox', checked: r.activo });
    const finde = el('input', { type: 'checkbox', checked: r.fines_de_semana });
    const hora = el('input', { id: 'rs-hora', type: 'time', value: r.hora, step: 300 });
    const dest = el('input', { id: 'rs-dest', value: r.destinatarios.join(', '), placeholder: r.efectivos.join(', ') || 'correo@avania.es' });
    const msg = el('div', { class: 'saved', role: 'status' });
    const save = async (e) => {
      e?.preventDefault(); msg.className = 'saved'; msg.textContent = 'Guardando…';
      try { await api('PUT', '/api/ajustes/resumen', { activo: activo.checked, fines_de_semana: finde.checked, hora: hora.value, destinatarios: dest.value }); msg.className = 'saved ok'; msg.textContent = 'Guardado'; setTimeout(draw, 900); }
      catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const test = async () => {
      msg.className = 'saved'; msg.textContent = 'Enviando…';
      try { const x = await api('POST', '/api/ajustes/resumen/prueba'); msg.className = x.enviado ? 'saved ok' : 'saved'; msg.textContent = x.enviado ? `Enviado a ${x.a.join(', ')}. Mira tu bandeja.` : x.motivo; }
      catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    box.onsubmit = save;
    box.replaceChildren(
      el('div', { class: 'row' }, el('h2', { class: 'grow', style: 'margin:0' }, 'Correo de cada mañana'),
        !r.correo_configurado ? el('span', { class: 'pill warn' }, 'Correo sin configurar') : r.activo ? el('span', { class: 'pill' }, 'Activo') : el('span', { class: 'pill bad' }, 'Apagado')),
      el('p', { class: 'muted' }, 'Cada mañana llega un correo con las tareas de Contenidos: las atrasadas, las de hoy, lo que se publica y las de los 2 días siguientes, por si se pueden adelantar. Si no hay nada que contar, no se manda.'),
      !r.correo_configurado ? el('p', { class: 'intro' }, 'Falta activar el correo en el servidor: ejecutar ', el('code', {}, 'bash /root/avania-marketing/scripts/correo.sh'), ' (usa el mismo buzón que Avania Setex).') : '',
      el('label', { class: 'av-switch' }, activo, el('i'), 'Mandar el correo cada mañana'),
      el('label', { for: 'rs-hora' }, 'Hora (Madrid)'), hora,
      el('label', { for: 'rs-dest' }, 'Destinatarios (separados por comas)'), dest,
      el('div', { class: 'muted hint' }, r.destinatarios.length ? '' : `Vacío: va a los superadministradores (${r.efectivos.join(', ') || 'ninguno'}).`),
      el('label', { class: 'av-switch', style: 'margin-top:12px' }, finde, el('i'), 'También sábados y domingos'),
      el('p', { class: 'muted' }, r.ultimo_envio ? `Último: ${new Date(`${r.ultimo_envio}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })} · ${r.ultimo_resultado || ''}` : 'Todavía no se ha mandado ninguno.',
        asunto_de_hoy ? [el('br'), `El de hoy sería: «${asunto_de_hoy}»`] : ''),
      msg,
      el('div', { class: 'row end' },
        el('a', { class: 'btn ghost', href: '/api/ajustes/resumen/vista', target: '_blank', rel: 'noopener' }, 'Ver cómo queda'),
        el('button', { type: 'button', class: 'btn ghost', disabled: !r.correo_configurado, onclick: test }, 'Enviarme una prueba'),
        el('button', { class: 'btn' }, 'Guardar')));
  };
  await draw();
  return box;
}

// Zernio: estadísticas automáticas de LinkedIn, YouTube e Instagram.
async function zernioCard() {
  const box = el('div');
  const draw = async () => {
    const [{ zernio: z }, { cuentas }, { canales }] = await Promise.all([api('GET', '/api/ajustes/zernio'), api('GET', '/api/ajustes/zernio/cuentas'), api('GET', '/api/contenidos/meta')]);
    const PLAT = { linkedin: 'LinkedIn', youtube: 'YouTube', instagram: 'Instagram' };
    const patch = async (a, body) => { try { await api('PATCH', `/api/ajustes/zernio/cuentas/${encodeURIComponent(a.id)}`, body); toast('Guardado'); } catch (er) { toast(er.message); draw(); } };
    const tablaCuentas = cuentas.length ? [el('h3', {}, 'Qué cuentas se leen'),
      el('p', { class: 'muted' }, 'El canal es el de Contenidos al que suman sus seguidores. Las cuentas de clientes de Avania Setex no aparecen aquí ni se leen nunca.'),
      el('div', { class: 'tablecard' }, el('table', { class: 'zr-cuentas' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Cuenta'), el('th', {}, 'Canal'), el('th', {}, 'Leer'))),
        el('tbody', {}, cuentas.map((a) => el('tr', { class: a.leer ? '' : 'off' },
          el('td', { 'data-l': 'Cuenta' }, el('span', { class: `pill plat ${a.platform}` }, PLAT[a.platform] || a.platform), ' ', el('b', {}, a.name)),
          el('td', { 'data-l': 'Canal' }, el('select', { 'aria-label': `Canal de ${a.name}`, onchange: (e) => patch(a, { channel: e.target.value }) },
            el('option', { value: '' }, '— Ninguno —'), canales.map((c) => el('option', { value: c, selected: a.channel === c }, c)))),
          el('td', { 'data-l': 'Leer' }, el('label', { class: 'av-switch' }, el('input', { type: 'checkbox', checked: a.leer, 'aria-label': `Leer ${a.name}`, onchange: (e) => patch(a, { leer: e.target.checked }) }), el('i'))))))))] : '';
    const token = el('input', { id: 'zr-token', type: 'password', autocomplete: 'off', placeholder: z.has_token ? 'Guardada (escribe otra para cambiarla)' : 'sk_…' });
    const msg = el('div', { class: 'saved', role: 'status' });
    const t = z.last_test;
    const probar = async () => {
      msg.className = 'saved'; msg.textContent = 'Comprobando con Zernio…';
      try { await api('POST', '/api/ajustes/zernio/probar'); msg.className = 'saved ok'; msg.textContent = 'Comprobado.'; setTimeout(draw, 900); }
      catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const save = async (e) => {
      e.preventDefault();
      if (!token.value.trim()) { if (z.has_token) return probar(); msg.className = 'saved bad'; msg.textContent = 'Pega la clave de Zernio.'; return; }
      msg.className = 'saved'; msg.textContent = 'Guardando…';
      try { await api('PUT', '/api/ajustes/zernio', { token: token.value.trim() }); token.value = ''; await probar(); }
      catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const estado = !z.has_token ? el('span', { class: 'pill warn' }, 'Sin conectar')
      : !t ? el('span', { class: 'pill warn' }, 'Sin comprobar')
      : t.estadisticas === false ? el('span', { class: 'pill bad' }, 'Plan sin estadísticas')
      : el('span', { class: 'pill' }, 'Conectado');
    const resultado = t ? el('div', { class: 'zr-result' },
      el('p', { class: 'muted' }, `Comprobado el ${new Date(t.at).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}.`),
      t.perfiles_de_clientes ? el('p', { class: 'intro warn' }, el('b', {}, `Esta clave ve también ${t.perfiles_de_clientes} perfiles de clientes de Avania Setex.`), ' Sus cuentas no se leen ni se guardan, pero lo más seguro es una clave limitada al perfil de AVANIA y de solo lectura.') : '',
      t.estadisticas === false ? el('p', { class: 'intro warn' }, el('b', {}, 'Tu plan de Zernio no incluye estadísticas.'), ' Hay que añadir el extra «Analytics» o pasar a un plan por uso.') : '',
      t.cuentas.length ? '' : el('p', { class: 'muted' }, 'Todavía no hay ningún LinkedIn, YouTube ni Instagram de AVANIA conectado en Zernio.')) : '';
    box.replaceChildren(el('form', { class: 'card settings', onsubmit: save },
      el('div', { class: 'row' }, el('h2', { class: 'grow', style: 'margin:0' }, 'Zernio'), estado),
      el('p', { class: 'muted' }, 'Con Zernio conectado, Estadísticas traerá sola las visualizaciones, interacciones y seguidores de LinkedIn, YouTube e Instagram. Se traen solas cada 6 horas.'),
      el('ol', { class: 'steps muted' },
        el('li', {}, 'En Zernio, crea un perfil «Avania Marketing» y conecta en él el LinkedIn y los canales de YouTube.'),
        el('li', {}, 'En API keys → Create API key: limítala a ese perfil y déjala de solo lectura. Copia la clave (empieza por sk_).'),
        el('li', {}, 'Pégala aquí y guarda. Se guarda cifrada y no se vuelve a enseñar.')),
      el('label', { for: 'zr-token' }, 'Clave de API de Zernio'), token,
      resultado, tablaCuentas, msg,
      el('div', { class: 'row end' },
        z.has_token ? el('button', { type: 'button', class: 'btn ghost danger', onclick: async () => { if (!(await askConfirm({ title: 'Desconectar Zernio', text: 'Se borra la clave guardada. Las estadísticas ya anotadas se quedan.', ok: 'Desconectar', danger: true }))) return; await api('PUT', '/api/ajustes/zernio', { token: '' }); draw(); } }, 'Desconectar') : '',
        el('button', { class: 'btn' }, 'Guardar y comprobar'))));
  };
  await draw();
  return box;
}

// AVANIA Funnels: correos enviados de verdad (campañas de correo de la subcuenta de AVANIA).
const ESTADO_CAMPAÑA = { sent: 'Enviada', scheduled: 'Programada', processing: 'Enviándose', draft: 'Borrador', paused: 'En pausa', cancelled: 'Cancelada', failed: 'Falló', archived: 'Archivada' };
async function funnelsCard() {
  const box = el('div');
  const draw = async () => {
    const [{ funnels: f, campañas }, { piezas }] = await Promise.all([api('GET', '/api/ajustes/funnels'), api('GET', '/api/contenidos/piezas')]);
    const correos = piezas.filter((p) => p.format === 'Correo' || p.channel === 'Email').sort((a, b) => (a.title < b.title ? -1 : 1));
    const loc = el('input', { id: 'fn-loc', value: f.location_id, autocomplete: 'off', placeholder: 'Por ejemplo ve9EPM428h8vShlRW1KT' });
    const token = el('input', { id: 'fn-token', type: 'password', autocomplete: 'off', placeholder: f.has_token ? 'Guardado (escribe otro para cambiarlo)' : 'pit-…' });
    const msg = el('div', { class: 'saved', role: 'status' });
    const traer = async () => {
      msg.className = 'saved'; msg.textContent = 'Leyendo los correos de AVANIA Funnels…';
      try {
        const { resultado: r } = await api('POST', '/api/ajustes/funnels/sincronizar');
        msg.className = 'saved ok'; msg.textContent = `${r.campañas} campañas: ${r.enviadas} enviadas, ${r.programadas} programadas. ${r.piezas_cambiadas} piezas puestas al día.`;
        setTimeout(draw, 1500);
      } catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const save = async (e) => {
      e.preventDefault();
      msg.className = 'saved'; msg.textContent = 'Comprobando con AVANIA Funnels…';
      try {
        await api('PUT', '/api/ajustes/funnels', { location_id: loc.value.trim(), ...(token.value.trim() ? { token: token.value.trim() } : {}) });
        token.value = '';
        if (!loc.value.trim()) throw new Error('Falta el ID de la subcuenta.');
        await api('POST', '/api/ajustes/funnels/probar');
        await traer();
      } catch (er) { msg.className = 'saved bad'; msg.textContent = er.message; }
    };
    const enlazar = async (c, body) => { try { await api('PATCH', `/api/ajustes/funnels/campanas/${encodeURIComponent(c.id)}`, body); toast('Guardado'); draw(); } catch (er) { toast(er.message); draw(); } };
    const fecha = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
    const visibles = campañas.filter((c) => c.status !== 'archived');
    const tabla = visibles.length ? [el('h3', {}, 'Correos leídos'),
      el('p', { class: 'muted' }, 'Cada campaña se cruza con su pieza de Correo (por el número «Correo N», el asunto o el nombre). La enviada pasa la pieza a Publicado con la fecha real; la programada, a Programado. Si no la encuentra, elige la pieza o créala.'),
      el('div', { class: 'tablecard' }, el('table', { class: 'zr-cuentas fn-camp' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Campaña'), el('th', {}, 'Estado'), el('th', {}, 'Salió'), el('th', {}, 'Pieza'))),
        el('tbody', {}, visibles.map((c) => el('tr', { class: c.piece_id ? '' : 'off' },
          el('td', { 'data-l': 'Campaña' }, el('b', {}, c.name)),
          el('td', { 'data-l': 'Estado' }, el('span', { class: `pill ${c.status === 'sent' ? 'ok' : c.status === 'failed' ? 'bad' : ['scheduled', 'processing'].includes(c.status) ? '' : 'warn'}` }, ESTADO_CAMPAÑA[c.status] || c.status || '—')),
          el('td', { 'data-l': 'Salió' }, fecha(c.sent_on)),
          el('td', { 'data-l': 'Pieza' }, el('div', { class: 'row', style: 'gap:6px;flex-wrap:nowrap' },
            el('select', { 'aria-label': `Pieza de ${c.name}`, onchange: (e) => enlazar(c, { piece_id: e.target.value || null }) },
              el('option', { value: '' }, '— Sin pieza —'), correos.map((p) => el('option', { value: p.id, selected: c.piece_id === p.id }, p.title))),
            c.piece_id ? '' : el('button', { type: 'button', class: 'btn ghost small', title: 'Crea una pieza de Correo con este nombre y su fecha', onclick: () => enlazar(c, { crear: true }) }, 'Crear'))))))))] : '';
    const t = f.last_test, r = f.last_result;
    const estado = !f.has_token || !f.location_id ? el('span', { class: 'pill warn' }, 'Sin conectar') : f.last_error ? el('span', { class: 'pill bad' }, 'Con error') : !t ? el('span', { class: 'pill warn' }, 'Sin comprobar') : el('span', { class: 'pill' }, 'Conectado');
    box.replaceChildren(el('form', { class: 'card settings', onsubmit: save },
      el('div', { class: 'row' }, el('h2', { class: 'grow', style: 'margin:0' }, 'AVANIA Funnels · correos'), estado),
      el('p', { class: 'muted' }, 'Con AVANIA Funnels conectado, Contenidos sabe qué correos han salido de verdad y cuándo, y los pone así en el calendario. Se mira solo cada 6 horas.'),
      el('ol', { class: 'steps muted' },
        el('li', {}, 'Entra en app.avania.marketing, en la subcuenta de AVANIA (la que envía los correos del canal).'),
        el('li', {}, 'Ajustes → Configuración de la empresa: copia el ID de la subcuenta («Location ID») y pégalo abajo.'),
        el('li', {}, 'Ajustes → Integraciones privadas → Crear nueva integración. Nombre: «Avania Marketing». Permiso: solo «View Email Campaigns» (emails/schedule.readonly). Copia el token (empieza por pit-).'),
        el('li', {}, 'Pégalo aquí y guarda. Se guarda cifrado y no se vuelve a enseñar.')),
      el('label', { for: 'fn-loc' }, 'ID de la subcuenta (Location ID)'), loc,
      el('label', { for: 'fn-token' }, 'Token de la integración privada'), token,
      f.last_sync ? el('p', { class: 'muted' }, `Última lectura: ${new Date(f.last_sync).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}${f.last_error ? ` · falló: ${f.last_error}` : r ? ` · ${r.campañas} campañas, ${r.enviadas} enviadas, ${r.programadas} programadas${r.sin_pieza ? `, ${r.sin_pieza} sin pieza` : ''}` : ''}`) : '',
      tabla, msg,
      el('div', { class: 'row end' },
        f.has_token ? el('button', { type: 'button', class: 'btn ghost danger', onclick: async () => { if (!(await askConfirm({ title: 'Desconectar AVANIA Funnels', text: 'Se borra el token guardado. Las fechas ya puestas en las piezas se quedan.', ok: 'Desconectar', danger: true }))) return; await api('PUT', '/api/ajustes/funnels', { token: '' }); draw(); } }, 'Desconectar') : '',
        f.has_token && f.location_id ? el('button', { type: 'button', class: 'btn ghost', onclick: traer }, 'Traer de Funnels') : '',
        el('button', { class: 'btn' }, 'Guardar y comprobar'))));
  };
  await draw();
  return box;
}

async function notionCard() {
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
  return box;
}

// Ajustes por pestañas: cada una carga solo lo suyo (#/ajustes/<pestaña>).
const PESTAÑAS = [
  ['general', 'General', async () => [await resumenCard(), await opcionesCard()]],
  ['notion', 'Notion', notionCard],
  ['zernio', 'Zernio', zernioCard],
  ['funnels', 'AVANIA Funnels', funnelsCard],
];
export async function ajustesView(_ctx, sub) {
  const actual = PESTAÑAS.find(([k]) => k === sub) || PESTAÑAS[0];
  const tabs = el('nav', { class: 'tabs viewtabs', 'aria-label': 'Secciones de Ajustes' }, PESTAÑAS.map(([k, t]) =>
    el('a', { href: `#/ajustes/${k}`, class: k === actual[0] ? 'on' : '', 'aria-current': k === actual[0] ? 'page' : null }, t)));
  return [el('div', { class: 'pagehead' }, el('h1', {}, 'Ajustes')), tabs, ...[await actual[2]()].flat()];
}
