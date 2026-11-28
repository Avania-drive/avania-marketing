// Servidor de prueba para mirar la interfaz en el navegador sin tocar la base real ni Notion.
//   node test/demo.mjs [puerto]   → entra con demo@avania.es / demo-clave-larga
process.env.MARKETING_PGLITE = '1';
process.env.MARKETING_NO_LISTEN = '1';
process.env.DATABASE_URL = '';
process.env.SECRETS_KEY = 'b'.repeat(64);
const { migrate } = await import('../src/migrate.js');
const { q } = await import('../src/db.js');
const { hashPassword } = await import('../src/crypto.js');
const { importInitial } = await import('../scripts/importar-inicial.mjs');
const { app } = await import('../src/index.js');
await migrate(() => {});
await importInitial();
// DEMO_DATA=archivo.json: sustituye las piezas por una copia (p. ej. un volcado de la base real, solo lectura).
if (process.env.DEMO_DATA) {
  const fs = await import('node:fs');
  const rows = JSON.parse(fs.readFileSync(process.env.DEMO_DATA, 'utf8'));
  await q('update pieces set parent_id = null'); await q('delete from pieces');
  const cols = ['id', 'notion_id', 'title', 'status', 'format', 'channel', 'series', 'publish_on', 'my_task', 'task_on', 'published_url', 'drive_url', 'copy', 'result', 'views', 'interactions', 'contacts', 'retention', 'result_notes', 'impressions', 'reactions', 'comments', 'shares', 'clicks', 'watch_minutes', 'stats_at', 'stats_source'];
  for (const r of rows) await q(`insert into pieces (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, cols.map((c) => r[c] ?? null));
  for (const r of rows.filter((x) => x.parent_id)) await q('update pieces set parent_id = $2 where id = $1', [r.id, r.parent_id]);
  console.log(`demo con ${rows.length} piezas de ${process.env.DEMO_DATA}`);
}
// DEMO_REDES=archivo.json: cuentas, publicaciones y seguidores de Zernio (volcado de la base real) para ver Estadísticas.
if (process.env.DEMO_REDES) {
  const fs = await import('node:fs');
  const R = JSON.parse(fs.readFileSync(process.env.DEMO_REDES, 'utf8'));
  const ins = async (table, rows) => { for (const r of rows || []) { const c = Object.keys(r); await q(`insert into ${table} (${c.join(',')}) values (${c.map((_, i) => `$${i + 1}`).join(',')}) on conflict do nothing`, c.map((k) => r[k])); } };
  await q('truncate options'); await ins('options', R.options);
  await ins('social_accounts', R.accounts); await ins('social_followers', R.followers);
  await ins('social_posts', (R.posts || []).map((p) => ({ ...p, piece_id: null })));
  await q('truncate channel_stats'); await ins('channel_stats', R.channel_stats);
  // Zernio «conectado» sin clave de verdad: «Traer de Zernio» fallará, pero se ve la pantalla.
  await q("insert into settings (key, value, secret) values ('zernio', jsonb_build_object('last_sync', now()), 'demo') on conflict (key) do update set secret = 'demo', value = excluded.value");
  console.log(`demo con redes de ${process.env.DEMO_REDES}`);
}
await q("insert into team_users (email, name, role, password_hash, must_change_password) values ('demo@avania.es', 'Pascual Vila', 'super_admin', $1, false)", [hashPassword('demo-clave-larga')]);
const port = Number(process.argv[2] || 3905);
app.listen(port, '127.0.0.1', () => console.log(`demo en http://127.0.0.1:${port}`));
