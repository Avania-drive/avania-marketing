// Carga en Postgres la copia de Notion guardada en data/notion-inicial.json (59 piezas, 28-nov-2026).
//   npm run importar
// Solo añade las piezas que faltan (por su id de Notion); no pisa nada de lo que ya haya.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { q, closeDb } from '../src/db.js';
import { addMissingOptions } from '../src/options.js';

export async function importInitial(file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'notion-inicial.json')) {
  const { piezas } = JSON.parse(fs.readFileSync(file, 'utf8'));
  let nuevas = 0;
  for (const p of piezas) {
    const r = await q(`insert into pieces (notion_id, title, status, format, channel, series, publish_on, my_task, task_on, published_url, drive_url, copy, result)
                       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (notion_id) do nothing`,
    [p.id, p.t, p.e, p.f || null, p.c || null, p.s || null, p.d || null, p.mt || null, p.dt || null, p.l || null, p.dr || null, p.cp || null, p.r || null]);
    nuevas += r.rowCount;
  }
  for (const p of piezas.filter((x) => x.sd)) {
    await q('update pieces set parent_id = (select id from pieces where notion_id = $2) where notion_id = $1 and parent_id is null', [p.id, p.sd]);
  }
  await addMissingOptions();
  return { total: piezas.length, nuevas };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { const r = await importInitial(); console.log(`Importadas ${r.nuevas} piezas nuevas de ${r.total}.`); }
  catch (e) { console.error('error al importar:', e.message); process.exitCode = 1; }
  await closeDb();
}
