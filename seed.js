// Builds the database from Parmesan_Cheese_Database.sql (sections 1-3: DROP, CREATE, INSERT).
import { readFileSync } from 'node:fs';
import { pool, query } from './db.js';

const sql = readFileSync(new URL('./Parmesan_Cheese_Database.sql', import.meta.url), 'utf8');
const cut = sql.indexOf('-- 4. QUERIES');
const setup = cut === -1 ? sql : sql.slice(0, sql.lastIndexOf('\n', cut));

await pool.query(setup);

for (const t of ['farm', 'milk_batch', 'cheese_wheel', 'aging_record', 'quality_check']) {
  const [{ n }] = await query(`SELECT COUNT(*) AS n FROM ${t}`);
  console.log(`${t}: ${n} rows`);
}
await pool.end();
