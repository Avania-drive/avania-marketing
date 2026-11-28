// Canales y series de Contenidos: listas editables guardadas en la tabla `options`.
import { q } from './db.js';

// tipo → columna de `pieces`
export const KINDS = { canal: 'channel', serie: 'series' };

export async function optionsOf() {
  const r = await q('select kind, name from options order by position, lower(name)');
  return { canales: r.rows.filter((o) => o.kind === 'canal').map((o) => o.name), series: r.rows.filter((o) => o.kind === 'serie').map((o) => o.name) };
}

// Añade a las listas lo que usen las piezas y aún no esté (p. ej. un canal nuevo creado en Notion).
export async function addMissingOptions() {
  for (const [kind, col] of Object.entries(KINDS)) {
    await q(`insert into options (kind, name, position)
             select distinct $1::text, p.${col}, 100 from pieces p
             where p.${col} is not null and not exists (select 1 from options o where o.kind = $1 and lower(o.name) = lower(p.${col}))
             on conflict do nothing`, [kind]);
  }
}
