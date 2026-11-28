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
  const cols = ['id', 'notion_id', 'title', 'status', 'format', 'channel', 'series', 'publish_on', 'my_task', 'task_on', 'published_url', 'drive_url', 'copy', 'result', 'views', 'interactions', 'contacts', 'retention', 'result_notes'];
  for (const r of rows) await q(`insert into pieces (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})`, cols.map((c) => r[c] ?? null));
  for (const r of rows.filter((x) => x.parent_id)) await q('update pieces set parent_id = $2 where id = $1', [r.id, r.parent_id]);
  console.log(`demo con ${rows.length} piezas de ${process.env.DEMO_DATA}`);
}
await q("insert into team_users (email, name, role, password_hash, must_change_password) values ('demo@avania.es', 'Pascual Vila', 'super_admin', $1, false)", [hashPassword('demo-clave-larga')]);
const port = Number(process.argv[2] || 3905);
app.listen(port, '127.0.0.1', () => console.log(`demo en http://127.0.0.1:${port}`));
