// Acceso a Postgres por DATABASE_URL (local en este servidor desde 26-nov; sin SSL si es localhost). Con MARKETING_PGLITE=1 y sin DATABASE_URL se usa una base en memoria (solo para las pruebas).
import 'dotenv/config';
import pg from 'pg';

// Las fechas (DATE) se quedan como texto «2026-10-31» y los importes (numeric) como número, sin sorpresas de zona horaria.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

export const usingPglite = !process.env.DATABASE_URL && process.env.MARKETING_PGLITE === '1';
let impl;
if (usingPglite) {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const db = new PGlite({ parsers: { [types.DATE]: (v) => v, [types.NUMERIC]: (v) => (v === null ? null : Number(v)) } });
  impl = { q: (t, p) => db.query(t, p), exec: (t) => db.exec(t), end: () => db.close() };
} else {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '') ? false : { rejectUnauthorized: false }, max: 5 });
  impl = { q: (t, p) => pool.query(t, p), exec: (t) => pool.query(t), end: () => pool.end() };
}
export const q = (text, params) => impl.q(text, params);
export const execSql = (text) => impl.exec(text);
export const closeDb = () => impl.end();
