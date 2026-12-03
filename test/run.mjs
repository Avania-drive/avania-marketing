// Pruebas de Avania Marketing contra una base en memoria (PGlite). Nunca tocan la base real ni Notion.
process.env.MARKETING_PGLITE = '1';
process.env.MARKETING_NO_LISTEN = '1';
process.env.DATABASE_URL = '';   // vacío (no borrado): dotenv no lo rellena y las pruebas nunca tocan la base real
process.env.SECRETS_KEY = 'a'.repeat(64);
// Sin correo de verdad: vacíos (no borrados) para que dotenv no los rellene con los del servidor y nunca se envíe nada.
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'MAIL_FROM']) process.env[k] = '';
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
const zernioCalls = [];
let zernioSinPlan = true;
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
    zernioCalls.push(String(url));
    if (auth !== 'Bearer sk_prueba_0123456789abcdefghij') return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st });
    if (url.endsWith('/profiles')) return J({ profiles: [{ _id: 'p1', name: 'Default' }, { _id: 'p2', name: 'setex-cliente-1' }] });
    if (url.endsWith('/accounts')) return J({ accounts: [
      { _id: 'a1', platform: 'linkedin', displayName: 'AVANIA', profileId: 'p1' },
      { _id: 'a2', platform: 'youtube', displayName: 'Avania Clinical', profileId: { _id: 'p1' } },
      { _id: 'a3', platform: 'whatsapp', displayName: 'no cuenta', profileId: 'p1' },
      { _id: 'c1', platform: 'instagram', displayName: 'Clínica cliente', profileId: 'p2' }] });
    if (url.includes('/accounts/follower-stats')) {
      const id = new URL(url).searchParams.get('accountIds');
      return J({ accounts: [{ _id: id, currentFollowers: 1200 }], stats: { [id]: [{ date: '2026-10-01', followers: 1000 }, { date: '2026-11-27', followers: 1200 }] } });
    }
    if (url.includes('/analytics')) {
      if (zernioSinPlan) return J({ error: 'analytics_addon_required' }, 402);
      const id = new URL(url).searchParams.get('accountId');
      if (id === 'c1') return J({ posts: [{ _id: 'pc', platformPostUrl: 'https://instagram.com/p/CLIENTE' }] });
      if (id === 'a2') return J({ posts: [{ _id: 'y1', publishedAt: '2026-11-20T10:00:00Z', platformPostUrl: 'https://www.youtube.com/watch?v=abcdefghijk', content: 'Vídeo', analytics: { views: 900, likes: 40, comments: 5 } }], pagination: { total: 1 } });
      if (id === 'a1') return J({ posts: [{ _id: 'l1', publishedAt: '2026-11-25T10:00:00Z', platformPostUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000001/', content: 'Post', analytics: { impressions: 5000, likes: 80, comments: 12, shares: 3, clicks: 40 } }], pagination: { total: 1 } });
      return J({ posts: [] });
    }
    if (url.includes('/posts?') && url.includes('status=scheduled')) return J({ posts: [
      { _id: 's1', title: '', content: 'Post programado de prueba\nmás texto', platforms: [{ platform: 'linkedin', accountId: { _id: 'a1' }, scheduledFor: '2027-01-12T08:00:00Z' }] },
      { _id: 's2', content: 'Del cliente', platforms: [{ platform: 'instagram', accountId: 'c1', scheduledFor: '2027-01-13T08:00:00Z' }] }] });
    return new Response('{}', { status: 404 });
  }
  if (String(url).startsWith('https://services.leadconnectorhq.com')) {
    const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st });
    if ((opts.headers?.Authorization || '') !== 'Bearer pit-prueba-0123456789abcdefghij') return J({ message: 'Invalid JWT' }, 401);
    if (!String(url).includes('/locations/LocAvania0123456789/')) return J({ message: 'token does not have access to this location' }, 403);
    const todas = [
      { id: 'e1', name: 'Correo 1 — Lanzamiento del canal', status: 'sent', updatedAt: '2026-11-21T08:30:00Z' },
      { id: 'e2', name: 'Correo 2: el doble check', status: 'scheduled', updatedAt: '2026-11-27T10:00:00Z' },
      { id: 'e3', name: 'Newsletter suelta', status: 'sent', updatedAt: '2026-10-10T22:30:00Z' },
      { id: 'e5', name: '[NEWS] Novedades de noviembre', status: 'sent', updatedAt: '2026-11-12T10:00:00Z' },
      { id: 'e6', name: 'Correo 1 — Lanzamiento del canal resend-unopened', status: 'sent', updatedAt: '2026-11-24T10:00:00Z' },
      { id: 'e4', name: 'Borrada', status: 'sent', deleted: true }];
    const u = new URL(url), off = Number(u.searchParams.get('offset') || 0), lim = Number(u.searchParams.get('limit') || 10);
    return J({ campaigns: todas.slice(off, off + lim), total: todas.length });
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
ok('Avania Reply en la portada con su enlace', (await ana.call('GET', '/api/apps')).j.apps.some((x) => x.slug === 'reply' && x.url === 'https://reply.goavania.com/dashboard'));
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
const { postKey } = await import('../src/zernio.js');
ok('clave de enlace YouTube', postKey('https://youtu.be/abcdefghijk?t=3') === postKey('https://www.youtube.com/watch?v=abcdefghijk'));
ok('clave de enlace LinkedIn', postKey('https://www.linkedin.com/posts/avania_algo-activity-7300000000000000001-AbCd') === postKey('https://www.linkedin.com/feed/update/urn:li:activity:7300000000000000001/'));
ok('un miembro no ve los ajustes de Zernio', (await ana.call('GET', '/api/ajustes/zernio')).s === 403);
ok('sin conectar', (await sup.call('GET', '/api/ajustes/zernio')).j.zernio?.has_token === false);
ok('Estadísticas sin Zernio', (await ana.call('GET', '/api/estadisticas/redes')).j.zernio?.has_token === false);
ok('clave con mala pinta → 400', (await sup.call('PUT', '/api/ajustes/zernio', { token: 'ntn_otra' })).s === 400);
ok('clave que Zernio no acepta → 400', (await sup.call('PUT', '/api/ajustes/zernio', { token: 'sk_mala_0123456789abcdefghij' })).s === 200 && (await sup.call('POST', '/api/ajustes/zernio/probar')).s === 400);
let z = await sup.call('PUT', '/api/ajustes/zernio', { token: 'sk_prueba_0123456789abcdefghij' });
ok('guarda la clave sin enseñarla', z.j.zernio?.has_token === true && !JSON.stringify(z.j).includes('sk_prueba'));
ok('cifrada en settings', !(await q("select secret from settings where key = 'zernio'")).rows[0].secret.includes('sk_prueba'));
z = await sup.call('POST', '/api/ajustes/zernio/probar');
ok('lista LinkedIn y YouTube de AVANIA (ni WhatsApp ni el cliente)', z.j.cuentas?.map((c) => c.plataforma).join() === 'LinkedIn,YouTube', JSON.stringify(z.j));
ok('cuenta los perfiles y cuentas de clientes', z.j.perfiles_de_clientes === 1 && z.j.cuentas_de_clientes === 1);
ok('detecta plan sin estadísticas (402)', z.j.estadisticas === false);
ok('sincronizar sin plan → error claro', (await ana.call('POST', '/api/estadisticas/redes/sincronizar')).s === 409);
zernioSinPlan = false;
let cu = (await sup.call('GET', '/api/ajustes/zernio/cuentas')).j.cuentas;
ok('cuentas guardadas: solo las de AVANIA', cu.map((a) => a.id).sort().join() === 'a1,a2', JSON.stringify(cu));
ok('LinkedIn va solo al canal LinkedIn', cu.find((a) => a.id === 'a1').channel === 'LinkedIn');
ok('YouTube con dos canales posibles: sin canal', cu.find((a) => a.id === 'a2').channel === null);
ok('un miembro no cambia cuentas', (await ana.call('PATCH', '/api/ajustes/zernio/cuentas/a2', { channel: 'YouTube Avania Clinical' })).s === 403);
ok('canal no válido → 400', (await sup.call('PATCH', '/api/ajustes/zernio/cuentas/a2', { channel: 'Nada' })).s === 400);
ok('elige canal', (await sup.call('PATCH', '/api/ajustes/zernio/cuentas/a2', { channel: 'YouTube Avania Clinical' })).j.cuentas.find((a) => a.id === 'a2').channel === 'YouTube Avania Clinical');
// Pieza con el enlace del vídeo (otra forma de escribirlo) para comprobar que se enlaza.
const pz = (await ana.call('POST', '/api/contenidos/piezas', { title: 'Vídeo de prueba Zernio', status: 'Publicado', published_url: 'https://youtu.be/abcdefghijk', publish_on: '2026-11-20' })).j.pieza;
let sy = await ana.call('POST', '/api/estadisticas/redes/sincronizar');
ok('sincroniza 2 cuentas y 2 publicaciones', sy.j.resultado?.cuentas === 2 && sy.j.resultado?.publicaciones === 2, JSON.stringify(sy.j));
ok('nunca pide datos de la cuenta del cliente', !zernioCalls.some((u) => /c1/.test(u)));
ok('programado en Zernio → pieza Programado en su día', (await q("select format, status, publish_on::text as d, title from pieces where title = 'Post programado de prueba'")).rows.map((r) => `${r.format}|${r.status}|${r.d}`).join() === 'Post LinkedIn|Programado|2027-01-12');
ok('lo programado del cliente ni se guarda', (await q("select count(*)::int as n from social_scheduled where account_id = 'c1'")).rows[0].n === 0);
ok('publicado en noviembre sin pieza → se crea como Publicado', (await q("select status, publish_on::text as d from pieces where published_url like '%7300000000000000001%'")).rows.map((r) => `${r.status}|${r.d}`).join() === 'Publicado|2026-11-25');
ok('no guarda nada del cliente', (await q("select count(*)::int as n from social_posts where id = 'pc' or account_id = 'c1'")).rows[0].n === 0);
const pz2 = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas.find((p) => p.id === pz.id);
ok('la pieza recibe las vistas del vídeo', pz2.views === 900 && pz2.reactions === 40 && pz2.stats_source === 'youtube', JSON.stringify(pz2));
let rd = (await ana.call('GET', '/api/estadisticas/redes')).j;
ok('redes: cuentas con seguidores y crecimiento', rd.cuentas.length === 2 && rd.cuentas[0].followers === 1200);
ok('redes: publicaciones con la pieza enlazada', rd.posts.find((p) => p.id === 'y1')?.piece_title === 'Vídeo de prueba Zernio');
ok('seguidores en «Por canal»', (await ana.call('GET', '/api/estadisticas/seguidores')).j.seguidores.some((x) => x.channel === 'LinkedIn' && x.followers === 1200 && x.source === 'zernio'));
ok('dejar de leer una cuenta', (await sup.call('PATCH', '/api/ajustes/zernio/cuentas/a1', { leer: false })).s === 200 && (await ana.call('GET', '/api/estadisticas/redes')).j.cuentas.length === 1);
ok('desconectar', (await sup.call('PUT', '/api/ajustes/zernio', { token: '' })).j.zernio.has_token === false);

console.log('AVANIA Funnels (simulado)');
ok('un miembro no ve los ajustes de Funnels', (await ana.call('GET', '/api/ajustes/funnels')).s === 403);
ok('token con mala pinta → 400', (await sup.call('PUT', '/api/ajustes/funnels', { token: 'sk_otra_cosa_123456789012345' })).s === 400);
ok('ID de subcuenta con mala pinta → 400', (await sup.call('PUT', '/api/ajustes/funnels', { location_id: 'con espacios y mal' })).s === 400);
ok('sin conectar: sincronizar → 409', (await sup.call('POST', '/api/ajustes/funnels/sincronizar')).s === 409);
let fn = await sup.call('PUT', '/api/ajustes/funnels', { token: 'pit-prueba-0123456789abcdefghij', location_id: 'OtraSubcuenta0123' });
ok('guarda el token sin enseñarlo', fn.j.funnels?.has_token === true && !JSON.stringify(fn.j).includes('pit-prueba'));
ok('token cifrado en settings', !(await q("select secret from settings where key = 'funnels'")).rows[0].secret.includes('pit-prueba'));
ok('subcuenta sin permiso → 400 claro', (await sup.call('POST', '/api/ajustes/funnels/probar')).s === 400);
await sup.call('PUT', '/api/ajustes/funnels', { location_id: 'LocAvania0123456789' });
ok('probar cuenta las campañas', (await sup.call('POST', '/api/ajustes/funnels/probar')).j.campañas === 6);
const c1 = (await ana.call('POST', '/api/contenidos/piezas', { title: 'Correo 1 — Lanzamiento', format: 'Correo', status: 'Guion', publish_on: '2026-12-10' })).j.pieza;
const c2 = (await ana.call('POST', '/api/contenidos/piezas', { title: 'Correo 2 — El doble check azul', format: 'Correo', status: 'Guion', publish_on: '2026-12-17' })).j.pieza;
let fs = await sup.call('POST', '/api/ajustes/funnels/sincronizar');
ok('lee 5 campañas (la borrada no; el reenvío no cuenta como envío)', fs.j.resultado?.campañas === 5 && fs.j.resultado.enviadas === 3 && fs.j.resultado.programadas === 1, JSON.stringify(fs.j));
let pzs = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas;
const p1 = pzs.find((p) => p.id === c1.id), p2 = pzs.find((p) => p.id === c2.id);
ok('correo enviado → Publicado con la fecha del primer envío (no la del reenvío)', p1.status === 'Publicado' && p1.publish_on === '2026-11-21' && !p1.my_task, JSON.stringify(p1));
const nov = pzs.find((p) => p.title === 'Novedades de noviembre');
ok('correo de noviembre sin pieza → se crea, sin la etiqueta [NEWS]', nov?.format === 'Correo' && nov.status === 'Publicado' && nov.publish_on === '2026-11-12', JSON.stringify(nov));
ok('un reenvío nunca crea pieza propia', !pzs.some((p) => /resend/i.test(p.title)));
ok('correo programado → Programado sin tocar la fecha', p2.status === 'Programado' && p2.publish_on === '2026-12-17');
ok('queda en el historial', (await ana.call('GET', `/api/contenidos/piezas/${c1.id}/historial`)).j.historial.some((h) => /AVANIA Funnels: el correo salió el 2026-11-21/.test(h.what)));
const suelta = fs.j.campañas.find((c) => c.id === 'e3');
ok('la de antes de noviembre queda sin pieza, con el día de Madrid', suelta && !suelta.piece_id && suelta.sent_on === '2026-10-11', JSON.stringify(suelta));
ok('una segunda lectura no cambia nada más', (await sup.call('POST', '/api/ajustes/funnels/sincronizar')).j.resultado.piezas_cambiadas === 0);
ok('pieza que no existe → 400', (await sup.call('PATCH', '/api/ajustes/funnels/campanas/e3', { piece_id: 'nada' })).s === 400);
const cr = await sup.call('PATCH', '/api/ajustes/funnels/campanas/e3', { crear: true });
const nuevaC = cr.j.campañas?.find((c) => c.id === 'e3');
const pn = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas.find((p) => p.id === nuevaC?.piece_id);
ok('crear la pieza desde la campaña', pn?.format === 'Correo' && pn.status === 'Publicado' && pn.publish_on === '2026-10-11', JSON.stringify(pn));
ok('desconectar Funnels', (await sup.call('PUT', '/api/ajustes/funnels', { token: '' })).j.funnels.has_token === false);

console.log('Flujo de trabajo');
const { tareaDe, enSemana, replanificar } = await import('../src/flujo.js');
ok('enSemana: martes de la semana', enSemana('2027-01-13', 2) === '2027-01-12' && enSemana('2027-01-17', 2) === '2027-01-12');
ok('tarea de un post aprobado', tareaDe({ format: 'Post LinkedIn', status: 'Aprobada', publish_on: '2027-02-02' }).my_task === 'Escribir el post' && tareaDe({ format: 'Post LinkedIn', status: 'Aprobada', publish_on: '2027-02-02' }).task_on === '2027-01-26');
ok('una idea no lleva tarea', tareaDe({ format: 'Post LinkedIn', status: 'Idea', publish_on: '2027-02-02' }).my_task === null);
let fp = await ana.call('POST', '/api/contenidos/piezas', { title: 'Post de flujo', format: 'Post LinkedIn', channel: 'LinkedIn', status: 'Aprobada', publish_on: '2027-02-02' });
let todas = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas;
const post = todas.find((p) => p.id === fp.j.pieza.id), hijasPost = todas.filter((p) => p.parent_id === post.id);
ok('post aprobado: su tarea sale sola', post.my_task === 'Escribir el post' && post.task_on === '2027-01-26', JSON.stringify(post));
ok('post aprobado: microvídeo el viernes y sin correo', hijasPost.length === 1 && hijasPost.some((h) => h.format === 'Vídeo LinkedIn' && h.publish_on === '2027-02-05' && h.my_task === 'Escribir el guion del microvídeo'), JSON.stringify(hijasPost));
let fpp = await ana.call('PATCH', `/api/contenidos/piezas/${post.id}`, { status: 'Guion' });
ok('al pasar a Guion cambia la tarea', fpp.j.pieza.my_task === 'Revisar y programar el post' && fpp.j.pieza.task_on === '2027-01-31');
ok('no se duplican las derivadas', (await ana.call('GET', '/api/contenidos/piezas')).j.piezas.filter((p) => p.parent_id === post.id).length === 1);
await ana.call('PATCH', `/api/contenidos/piezas/${post.id}`, { publish_on: '2027-02-09' });
todas = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas;
ok('si el post cambia de fecha, sus derivadas se mueven igual', todas.filter((p) => p.parent_id === post.id).map((h) => h.publish_on).sort().join() === '2027-02-12');
await ana.call('PATCH', `/api/contenidos/piezas/${post.id}`, { my_task: 'Pedir la foto a Laura' });
ok('una tarea escrita a mano se respeta', (await ana.call('PATCH', `/api/contenidos/piezas/${post.id}`, { publish_on: '2027-02-16' })).j.pieza.my_task === 'Pedir la foto a Laura');
ok('programada: ya no queda tarea', (await ana.call('PATCH', `/api/contenidos/piezas/${post.id}`, { status: 'Programado' })).j.pieza.my_task === null);
const fv = (await ana.call('POST', '/api/contenidos/piezas', { title: 'Vídeo de flujo', format: 'Vídeo largo', channel: 'YouTube Avania Clinical', status: 'Aprobada', publish_on: '2027-02-04' })).j.pieza;
todas = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas;
ok('vídeo aprobado: correo el mismo día, todavía sin shorts', todas.filter((p) => p.parent_id === fv.id).map((h) => `${h.format}@${h.publish_on}`).join() === 'Correo@2027-02-04');
const fg = await ana.call('PATCH', `/api/contenidos/piezas/${fv.id}`, { status: 'Grabado' });
todas = (await ana.call('GET', '/api/contenidos/piezas')).j.piezas;
const shorts = todas.filter((p) => p.parent_id === fv.id && p.format === 'Short').map((h) => h.publish_on).sort();
ok('vídeo grabado: 5 shorts, uno al día después', fg.j.creadas === 5 && shorts.join() === '2027-02-05,2027-02-06,2027-02-07,2027-02-08,2027-02-09', JSON.stringify(shorts));
ok('vídeo grabado: su tarea es editar', fg.j.pieza.my_task === 'Editar el vídeo largo' && fg.j.pieza.task_on === '2027-01-30');
await q("update pieces set my_task = 'Tarea vieja', task_on = '2026-12-01' where id = $1", [fv.id]);
const sueltaPost = (await ana.call('POST', '/api/contenidos/piezas', { title: 'Post en miércoles', format: 'Post LinkedIn', channel: 'LinkedIn', status: 'Idea', publish_on: '2027-03-03' })).j.pieza;
const rp = await replanificar();
ok('replanificar: borra tareas viejas y pone las del flujo', rp.tareas_borradas > 0 && (await q('select my_task from pieces where id = $1', [fv.id])).rows[0].my_task === 'Editar el vídeo largo', JSON.stringify(rp));
ok('replanificar: el post pasa al martes de su semana', (await q('select publish_on::text as d from pieces where id = $1', [sueltaPost.id])).rows[0].d === '2027-03-02');

console.log('Paso a/desde Notion');
const props = toNotionProps({ title: 'Hola', status: 'Guion', publish_on: '2026-12-01', retention: 0.4, copy: 'x'.repeat(4000) });
ok('texto largo partido en trozos', props.Copy.rich_text.length === 3);
ok('ida y vuelta', fromNotionPage({ id: 'abc', properties: props }).publish_on === '2026-12-01');

server.close(); await closeDb();
console.log(`\n${pass} bien, ${failed} mal`);
process.exit(failed ? 1 : 0);
