// Pruebas de Avania Marketing contra una base en memoria (PGlite). Nunca tocan la base real ni Notion.
process.env.MARKETING_PGLITE = '1';
process.env.MARKETING_NO_LISTEN = '1';
process.env.DATABASE_URL = '';   // vacío (no borrado): dotenv no lo rellena y las pruebas nunca tocan la base real
process.env.SECRETS_KEY = 'a'.repeat(64);
const { migrate } = await import('../src/migrate.js');
const { q, closeDb } = await import('../src/db.js');
const { hashPassword } = await import('../src/crypto.js');
const { importInitial } = await import('../scripts/importar-inicial.mjs');
const { fromNotionPage, toNotionProps } = await import('../src/pieces.js');
const { app } = await import('../src/index.js');
await migrate(() => {});

// Notion simulado: ninguna llamada sale a internet.
const realFetch = globalThis.fetch;
const notionCalls = [];
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://api.notion.com')) {
    notionCalls.push({ url: String(url), method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
    const page = (id, title, estado) => ({ object: 'page', id, last_edited_time: '2026-11-28T10:00:00.000Z', properties: { 'Título': { title: [{ plain_text: title }] }, Estado: { status: { name: estado } }, Formato: { select: { name: 'Reel' } }, 'Sale de': { relation: [] } } });
    if (/\/data_sources\/[^/]+\/query$/.test(url)) return new Response(JSON.stringify({ results: [page('424e76e6-16b3-8126-99e0-e9319872ad4c', 'Vídeo 0 — cambiado en Notion', 'Grabado'), page('11111111-2222-3333-4444-555555555555', 'Pieza nueva de Notion', 'Idea')], has_more: false }), { status: 200 });
    if (/\/data_sources\/[^/]+$/.test(url)) return new Response(JSON.stringify({ title: [{ plain_text: 'Calendario de contenidos' }] }), { status: 200 });
    if (/\/pages\/[^/]+$/.test(url)) return new Response(JSON.stringify({ id: url.split('/').pop(), last_edited_time: '2026-11-28T11:00:00.000Z' }), { status: 200 });
    if (/\/pages$/.test(url)) return new Response(JSON.stringify({ id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', last_edited_time: '2026-11-28T11:00:00.000Z' }), { status: 200 });
    return new Response('{}', { status: 404 });
  }
  if (String(url).startsWith('https://zernio.com')) {
    const auth = opts.headers?.Authorization || '';
    if (auth !== 'Bearer sk_prueba_0123456789abcdefghij') return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    if (url.endsWith('/profiles')) return new Response(JSON.stringify({ profiles: [{ _id: 'p1', name: 'Avania Marketing' }] }), { status: 200 });
    if (url.endsWith('/accounts')) return new Response(JSON.stringify({ accounts: [{ _id: 'a1', platform: 'linkedin', displayName: 'AVANIA' }, { _id: 'a2', platform: 'youtube', displayName: 'Avania Clinical' }, { _id: 'a3', platform: 'whatsapp', displayName: 'no cuenta' }] }), { status: 200 });
    if (url.includes('/analytics')) return new Response(JSON.stringify({ error: 'analytics_addon_required' }), { status: 402 });
    return new Response('{}', { status: 404 });
  }
  return realFetch(url, opts);
};

const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
let pass = 0, failed = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { failed++; console.log(`  ✗ ${name} ${extra}`); } };
class Client {
  constructor() { this.cookie = ''; }
  async call(method, url, body) {
    const r = await realFetch(base + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) this.cookie = sc.split(';')[0];
    let j = {}; try { j = await r.json(); } catch { /* sin cuerpo */ }
    return { s: r.status, j };
  }
}
const mk = (email, role, pw = 'una-clave-larga-123', must = false) => q('insert into team_users (email, name, role, password_hash, must_change_password) values ($1,$2,$3,$4,$5)', [email, email.split('@')[0], role, hashPassword(pw), must]);
await mk('super@avania.es', 'super_admin'); await mk('ana@avania.es', 'member'); await mk('nueva@avania.es', 'member', 'temporal-123456', true);
const login = async (email, pw = 'una-clave-larga-123') => { const c = new Client(); const r = await c.call('POST', '/api/login', { email, password: pw }); return { c, r }; };

console.log('Acceso');
ok('sin sesión → 401', (await new Client().call('GET', '/api/contenidos/piezas')).s === 401);
ok('contraseña mala → 401', (await login('ana@avania.es', 'mala')).r.s === 401);
const sup = (await login('super@avania.es')).c, ana = (await login('ana@avania.es')).c;
const nueva = (await login('nueva@avania.es', 'temporal-123456')).c;
ok('con la temporal no se usa nada', (await nueva.call('GET', '/api/apps')).s === 403);
ok('cambia la temporal', (await nueva.call('POST', '/api/password', { current: 'temporal-123456', next: 'otra-clave-larga-456' })).s === 200);
ok('ya entra', (await nueva.call('GET', '/api/apps')).s === 200);
ok('escritura sin JSON → 415', (await realFetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status === 415);

console.log('Aplicaciones e importación');
ok('Contenidos en la portada', (await ana.call('GET', '/api/apps')).j.apps?.[0]?.slug === 'contenidos');
const imp = await importInitial();
ok('importa 59 piezas', imp.nuevas === 59, JSON.stringify(imp));
ok('reimportar no duplica', (await importInitial()).nuevas === 0);
let { j } = await ana.call('GET', '/api/contenidos/piezas');
ok('lista 59', j.piezas.length === 59);
const v4 = j.piezas.find((p) => p.title.startsWith('Vídeo 4'));
ok('derivadas del vídeo 4 enlazadas', j.piezas.filter((p) => p.parent_id === v4.id).length === 4);
ok('nada pendiente de Notion tras importar', j.piezas.every((p) => !p.notion_pending));

console.log('Piezas');
const reel = j.piezas.find((p) => p.title.startsWith('Reel 2'));
let r = await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { status: 'Grabado' });
ok('mover de estado', r.s === 200 && r.j.pieza.status === 'Grabado');
ok('sin Notion: queda pendiente de subir', r.j.pieza.notion_pending === true && r.j.notion.skipped);
ok('estado inventado → 400', (await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { status: 'Hecho' })).s === 400);
ok('enlace sin https → 400', (await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { drive_url: 'javascript:alert(1)' })).s === 400);
ok('retención > 100 % → 400', (await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { retention: 4 })).s === 400);
ok('no sale de sí misma', (await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { parent_id: reel.id })).s === 400);
r = await ana.call('POST', '/api/contenidos/piezas', { title: 'Carrusel de prueba', format: 'Carrusel', channel: 'Instagram', publish_on: '2026-12-20', parent_id: v4.id });
ok('crear pieza', r.s === 201 && r.j.pieza.parent_id === v4.id);
const nuevaPieza = r.j.pieza;
ok('crear sin título → 400', (await ana.call('POST', '/api/contenidos/piezas', { title: ' ' })).s === 400);
ok('historial', (await ana.call('GET', `/api/contenidos/piezas/${reel.id}/historial`)).j.historial?.[0]?.what === 'Estado: Guion → Grabado');
ok('archivar', (await ana.call('DELETE', `/api/contenidos/piezas/${nuevaPieza.id}`)).s === 200);
ok('ya no sale', !(await ana.call('GET', '/api/contenidos/piezas')).j.piezas.some((p) => p.id === nuevaPieza.id));

console.log('Canales y series');
let o = await ana.call('GET', '/api/contenidos/opciones');
ok('lista con usos', o.j.opciones.find((x) => x.name === 'LinkedIn')?.uses > 10);
r = await ana.call('POST', '/api/contenidos/opciones', { kind: 'canal', name: '  TikTok ' });
ok('cualquiera del equipo añade un canal', r.s === 201 && r.j.opcion.name === 'TikTok');
ok('repetido (sin distinguir mayúsculas) → 409', (await ana.call('POST', '/api/contenidos/opciones', { kind: 'canal', name: 'tiktok' })).s === 409);
ok('tipo raro → 400', (await ana.call('POST', '/api/contenidos/opciones', { kind: 'formato', name: 'X' })).s === 400);
ok('sale en meta', (await ana.call('GET', '/api/contenidos/meta')).j.canales.includes('TikTok'));
r = await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { channel: 'tiktok' });
ok('se puede usar (y queda con su nombre bien escrito)', r.s === 200 && r.j.pieza.channel === 'TikTok');
ok('canal inexistente → 400', (await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { channel: 'Twitch' })).s === 400);
const tik = (await ana.call('GET', '/api/contenidos/opciones')).j.opciones.find((x) => x.name === 'TikTok');
ok('un miembro no renombra', (await ana.call('PATCH', `/api/contenidos/opciones/${tik.id}`, { name: 'TikTok AVANIA' })).s === 403);
r = await sup.call('PATCH', `/api/contenidos/opciones/${tik.id}`, { name: 'TikTok AVANIA' });
ok('renombrar cambia las piezas', r.s === 200 && r.j.piezas === 1);
ok('la pieza lleva el nombre nuevo', (await ana.call('GET', '/api/contenidos/piezas')).j.piezas.find((p) => p.id === reel.id).channel === 'TikTok AVANIA');
ok('no se borra si lo usan', (await sup.call('DELETE', `/api/contenidos/opciones/${tik.id}`)).s === 409);
await ana.call('PATCH', `/api/contenidos/piezas/${reel.id}`, { channel: 'Instagram' });
ok('sin piezas, sí se borra', (await sup.call('DELETE', `/api/contenidos/opciones/${tik.id}`)).s === 200);
r = await ana.call('POST', '/api/contenidos/opciones', { kind: 'serie', name: 'Casos reales' });
ok('añadir serie', r.s === 201);

console.log('Estadísticas');
ok('Estadísticas en la portada', (await ana.call('GET', '/api/apps')).j.apps.some((x) => x.slug === 'estadisticas'));
const pub = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas.find((p) => p.status === 'Publicado');
r = await ana.call('PATCH', `/api/contenidos/piezas/${pub.id}`, { impressions: 1500, reactions: 40, comments: 6, shares: 3, clicks: 12 });
ok('anotar métricas', r.s === 200 && Number(r.j.pieza.impressions) === 1500 && r.j.pieza.stats_source === 'manual' && r.j.pieza.stats_at);
ok('las métricas solo de aquí no se marcan para Notion', r.j.pieza.notion_pending === false && r.j.notion.skipped);
ok('métrica negativa → 400', (await ana.call('PATCH', `/api/contenidos/piezas/${pub.id}`, { clicks: -1 })).s === 400);
ok('seguidores: anotar', (await ana.call('POST', '/api/estadisticas/seguidores', { channel: 'linkedin', on_date: '2026-11-20', followers: 812 })).s === 200);
await ana.call('POST', '/api/estadisticas/seguidores', { channel: 'LinkedIn', on_date: '2026-11-27', followers: 830 });
await ana.call('POST', '/api/estadisticas/seguidores', { channel: 'LinkedIn', on_date: '2026-11-27', followers: 835 });
const sg = (await ana.call('GET', '/api/estadisticas/seguidores')).j.seguidores.filter((x) => x.channel === 'LinkedIn');
ok('un dato por día (el último manda)', sg.length === 2 && Number(sg[1].followers) === 835);
ok('seguidores: canal raro → 400', (await ana.call('POST', '/api/estadisticas/seguidores', { channel: 'Twitch', on_date: '2026-11-27', followers: 1 })).s === 400);

console.log('Avisos y correo de cada mañana');
const { agenda } = await import('../src/agenda.js');
const { buildResumen, tickResumen, resumenConfig } = await import('../src/resumen.js');
let a = await agenda('2026-12-03');
ok('atrasadas antes del 3-dic', a.atrasadas.some((p) => p.title === 'Si tu clínica cerrara mañana') && a.atrasadas.every((p) => p.task_on < '2026-12-03'));
ok('tareas de hoy', a.hoy.map((p) => p.title).sort().join('|') === 'Vídeo 0 — Presentación del canal|Vídeo 1 — La franquicia sale antes que tú (y cómo ganarle sin bajar precios)', a.hoy.map((p) => p.title).join('|'));
ok('las ya grabadas no cuentan como tarea', !a.atrasadas.some((p) => p.id === reel.id));
ok('lo que se publica en esos días', a.salen.some((p) => p.title.startsWith('La pregunta que cambia')));
a = await agenda('2026-12-07');
ok('próximas: solo los 2 días siguientes', a.proximas.length > 0 && a.proximas.every((p) => p.task_on > '2026-12-07' && p.task_on <= '2026-12-09'), a.proximas.map((p) => p.task_on).join());
let m = buildResumen(a);
ok('asunto con hoy y atrasadas', /^Contenidos · hoy 2 tareas y \d+ atrasadas?$/.test(m.subject), m.subject);
ok('el correo lleva las tres partes', m.html.includes('Atrasadas') && m.html.includes('Hoy (2)') && m.html.includes('Próximos 2 días') && m.text.includes('PRÓXIMOS 2 DÍAS'));
ok('el correo escapa el HTML', !buildResumen({ ...a, hoy: [{ ...a.hoy[0], my_task: '<script>x</script>' }] }).html.includes('<script>x'));
ok('sin nada que contar no hay correo', buildResumen({ today: '2030-01-01', atrasadas: [], hoy: [], proximas: [], salen: [] }) === null);
ok('avisos por la API', Array.isArray((await ana.call('GET', '/api/contenidos/avisos')).j.hoy));
ok('ajustes del correo: solo admin', (await ana.call('GET', '/api/ajustes/resumen')).s === 403);
r = await sup.call('GET', '/api/ajustes/resumen');
ok('por defecto va a los superadmin', r.j.resumen.efectivos.includes('super@avania.es') && r.j.resumen.activo && !r.j.resumen.correo_configurado);
ok('hora mala → 400', (await sup.call('PUT', '/api/ajustes/resumen', { hora: '25:00' })).s === 400);
ok('destinatario malo → 400', (await sup.call('PUT', '/api/ajustes/resumen', { destinatarios: 'pepe@, ana@avania.es' })).s === 400);
r = await sup.call('PUT', '/api/ajustes/resumen', { hora: '07:30', destinatarios: 'Ana@avania.es, ana@avania.es; otro@avania.es' });
ok('guardar hora y destinatarios (sin repetir)', r.j.resumen.hora === '07:30' && r.j.resumen.efectivos.join() === 'ana@avania.es,otro@avania.es');
ok('prueba sin correo configurado → error claro', /no está configurado/.test((await sup.call('POST', '/api/ajustes/resumen/prueba')).j.error || ''));
await tickResumen(new Date('2026-12-03T09:00:00Z'));
ok('sin SMTP el reloj no hace nada ni marca el día', !(await resumenConfig()).ultimo_envio);

console.log('Administración');
ok('un miembro no ve ajustes', (await ana.call('GET', '/api/ajustes/notion')).s === 403);
ok('un miembro no ve usuarios', (await ana.call('GET', '/api/usuarios')).s === 403);
r = await sup.call('POST', '/api/usuarios', { email: 'pepe@avania.es', name: 'Pepe', role: 'member' });
ok('crear usuario con temporal', r.s === 201 && r.j.temporal?.length > 8);
ok('correo repetido → 409', (await sup.call('POST', '/api/usuarios', { email: 'pepe@avania.es' })).s === 409);
ok('clave de Notion rara → 400', (await sup.call('PUT', '/api/ajustes/notion', { token: 'hola' })).s === 400);

console.log('Notion (simulado)');
ok('sincronizar sin clave → 409', (await ana.call('POST', '/api/contenidos/notion/sincronizar')).s === 409);
r = await sup.call('PUT', '/api/ajustes/notion', { token: 'ntn_' + 'x'.repeat(40) });
ok('guardar clave', r.s === 200 && r.j.notion.has_token && !JSON.stringify(r.j).includes('xxxx'));
const enDb = (await q("select secret from settings where key = 'notion'")).rows[0].secret;
ok('la clave se guarda cifrada', enDb.startsWith('v1.') && !enDb.includes('xxxx'));
ok('probar conexión', (await sup.call('POST', '/api/ajustes/notion/probar')).j.title === 'Calendario de contenidos');
notionCalls.length = 0;
r = await ana.call('POST', '/api/contenidos/notion/sincronizar');
ok('sincroniza', r.s === 200, JSON.stringify(r.j));
ok('primero sube lo pendiente (Reel 2)', notionCalls.some((c) => c.method === 'PATCH' && c.body.properties.Estado?.status?.name === 'Grabado'));
ok('trae la pieza nueva', r.j.resultado.nuevas === 1);
j = (await ana.call('GET', '/api/contenidos/piezas')).j;
ok('Notion pisa lo no tocado aquí (Vídeo 0)', j.piezas.find((p) => p.notion_id === '424e76e616b3812699e0e9319872ad4c')?.status === 'Grabado');
ok('lo que ya no está en Notion se archiva', j.piezas.length === 2, String(j.piezas.length));
r = await ana.call('PATCH', `/api/contenidos/piezas/${j.piezas[0].id}`, { my_task: 'Probar la subida' });
ok('un cambio se sube al momento', r.j.notion?.ok === true && !r.j.pieza.notion_pending);
ok('la subida lleva solo el campo cambiado', Object.keys(notionCalls.at(-1).body.properties).join() === 'Mi tarea');

console.log('Zernio (simulado)');
ok('un miembro no ve los ajustes de Zernio', (await ana.call('GET', '/api/ajustes/zernio')).s === 403);
ok('sin conectar', (await sup.call('GET', '/api/ajustes/zernio')).j.zernio?.has_token === false);
ok('clave con mala pinta → 400', (await sup.call('PUT', '/api/ajustes/zernio', { token: 'ntn_otra' })).s === 400);
ok('clave que Zernio no acepta → 400', (await sup.call('PUT', '/api/ajustes/zernio', { token: 'sk_mala_0123456789abcdefghij' })).s === 200 && (await sup.call('POST', '/api/ajustes/zernio/probar')).s === 400);
let z = await sup.call('PUT', '/api/ajustes/zernio', { token: 'sk_prueba_0123456789abcdefghij' });
ok('guarda la clave sin enseñarla', z.j.zernio?.has_token === true && !JSON.stringify(z.j).includes('sk_prueba'));
ok('cifrada en settings', !(await q("select secret from settings where key = 'zernio'")).rows[0].secret.includes('sk_prueba'));
z = await sup.call('POST', '/api/ajustes/zernio/probar');
ok('lista LinkedIn y YouTube (no WhatsApp)', z.j.cuentas?.map((c) => c.plataforma).join() === 'LinkedIn,YouTube', JSON.stringify(z.j));
ok('detecta plan sin estadísticas (402)', z.j.estadisticas === false);
ok('guarda la última comprobación', (await sup.call('GET', '/api/ajustes/zernio')).j.zernio.last_test?.perfiles?.[0] === 'Avania Marketing');
ok('desconectar', (await sup.call('PUT', '/api/ajustes/zernio', { token: '' })).j.zernio.has_token === false);

console.log('Paso a/desde Notion');
const props = toNotionProps({ title: 'Hola', status: 'Guion', publish_on: '2026-12-01', retention: 0.4, copy: 'x'.repeat(4000) });
ok('texto largo partido en trozos', props.Copy.rich_text.length === 3);
ok('ida y vuelta', fromNotionPage({ id: 'abc', properties: props }).publish_on === '2026-12-01');

server.close(); await closeDb();
console.log(`\n${pass} bien, ${failed} mal`);
process.exit(failed ? 1 : 0);
