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
await q("insert into team_users (email, name, role, password_hash, must_change_password) values ('demo@avania.es', 'Pascual Vila', 'super_admin', $1, false)", [hashPassword('demo-clave-larga')]);
const port = Number(process.argv[2] || 3905);
app.listen(port, '127.0.0.1', () => console.log(`demo en http://127.0.0.1:${port}`));
