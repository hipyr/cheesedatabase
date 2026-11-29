import express from 'express';
import { pool, query } from './db.js';

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.static('public'));

// ---------- HTML helpers ----------
const esc = (v) =>
  v === null || v === undefined
    ? '<i>NULL</i>'
    : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout(title, body) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Parmesan DB</title><link rel="stylesheet" href="/style.css"></head>
<body>
<h1>Parmesan Cheese Database</h1>
<nav><a href="/">Home</a><a href="/wheels">Wheels</a><a href="/wheel">Wheel lookup</a><a href="/alerts">Alerts</a><a href="/reports">Reports</a><a href="/trace">Trace batch</a><a href="/update">Update</a></nav>
<hr>
<h2>${esc(title)}</h2>
${body}
</body></html>`;
}

function table(rows, linkWheel = false) {
  if (!rows.length) return '<p><i>No rows.</i></p>';
  const cols = Object.keys(rows[0]);
  const cell = (col, v) =>
    linkWheel && col === 'wheel_id' ? `<a href="/wheel?id=${esc(v)}">${esc(v)}</a>` : esc(v);
  return `<table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${cell(c, r[c])}</td>`).join('')}</tr>`)
    .join('')}</table>`;
}

// Runs a query and renders: heading, result table, and the SQL that produced it.
async function section(heading, sql, params = [], linkWheel = true) {
  const rows = await query(sql, params);
  return `<h3>${esc(heading)}</h3>${table(rows, linkWheel)}
<details><summary>SQL</summary><pre>${esc(sql.trim())}</pre>${
    params.length ? `<p>Parameters: ${params.map(esc).join(', ')}</p>` : ''
  }</details>`;
}

// Wraps a route so database errors show on the page instead of crashing.
const page = (title, fn) => async (req, res) => {
  try {
    res.send(layout(title, await fn(req, res)));
  } catch (err) {
    res.status(500).send(layout(title, `<p class="error">Database error: ${esc(err.message)}</p>`));
  }
};

// ---------- SQL (from Parmesan_Cheese_Database.sql, with $n parameters) ----------
const Q = {
  q1: `
SELECT w.wheel_id,
       w.production_month_year,
       f.farm_name,
       (SELECT qc.final_grade
        FROM quality_check qc
        WHERE qc.wheel_id = w.wheel_id
        ORDER BY qc.inspection_id DESC
        LIMIT 1) AS final_grade
FROM cheese_wheel w
JOIN milk_batch m ON m.milk_batch_id = w.milk_batch_id
JOIN farm f       ON f.farm_id       = m.farm_id
WHERE w.wheel_id = $1`,
  q2: `
SELECT w.wheel_id,
       f.farm_name, f.farm_location,
       m.collection_date, m.milk_quality, m.storage_location AS milk_storage,
       m.transported_date,
       w.milk_amount_used, w.milk_temp, w.rennet_amount,
       w.whey_starter_amount, w.production_month_year, w.salting_time
FROM cheese_wheel w
JOIN milk_batch m ON m.milk_batch_id = w.milk_batch_id
JOIN farm f       ON f.farm_id       = m.farm_id
WHERE w.wheel_id = $1`,
  q3: `
SELECT aging_id, aging_start_date, aging_end_date, storage_location,
       humidity_level, temperature, time_since_flip_brush
FROM aging_record
WHERE wheel_id = $1
ORDER BY aging_start_date DESC`,
  q4: `
SELECT inspection_id, hammer_test_result, final_grade
FROM quality_check
WHERE wheel_id = $1
ORDER BY inspection_id`,
  q5: `
SELECT w.wheel_id,
       w.production_month_year,
       CASE
           WHEN EXISTS (SELECT 1 FROM quality_check q WHERE q.wheel_id = w.wheel_id)
                THEN 'Graded'
           WHEN EXISTS (SELECT 1 FROM aging_record a
                        WHERE a.wheel_id = w.wheel_id AND a.aging_end_date IS NULL)
                THEN 'Aging'
           WHEN EXISTS (SELECT 1 FROM aging_record a WHERE a.wheel_id = w.wheel_id)
                THEN 'Aged, awaiting inspection'
           ELSE 'Produced, not yet aging'
       END AS current_stage
FROM cheese_wheel w
ORDER BY w.wheel_id`,
  q6: `
SELECT a.wheel_id, a.storage_location, a.time_since_flip_brush
FROM aging_record a
WHERE a.aging_end_date IS NULL
  AND a.time_since_flip_brush > 7`,
  q7: `
SELECT wheel_id, storage_location, humidity_level, temperature
FROM aging_record
WHERE aging_end_date IS NULL
  AND (humidity_level NOT BETWEEN 80 AND 90
       OR temperature NOT BETWEEN 16 AND 20)`,
  q8: `
SELECT f.farm_name, COUNT(w.wheel_id) AS wheels_produced
FROM farm f
LEFT JOIN milk_batch m   ON m.farm_id       = f.farm_id
LEFT JOIN cheese_wheel w ON w.milk_batch_id = m.milk_batch_id
GROUP BY f.farm_id, f.farm_name
ORDER BY wheels_produced DESC`,
  q9: `
SELECT qc.final_grade, COUNT(*) AS wheel_count
FROM quality_check qc
WHERE qc.inspection_id = (SELECT MAX(q2.inspection_id)
                          FROM quality_check q2
                          WHERE q2.wheel_id = qc.wheel_id)
GROUP BY qc.final_grade`,
  q10: `
SELECT w.wheel_id, w.production_month_year, qc.final_grade
FROM cheese_wheel w
LEFT JOIN quality_check qc ON qc.wheel_id = w.wheel_id
WHERE w.milk_batch_id = $1`,
  flip: `
UPDATE aging_record
SET time_since_flip_brush = 0
WHERE wheel_id = $1 AND aging_end_date IS NULL`,
  endAging: `
UPDATE aging_record
SET aging_end_date = $2
WHERE wheel_id = $1 AND aging_end_date IS NULL`,
  inspect: `
INSERT INTO quality_check VALUES
  ((SELECT COALESCE(MAX(inspection_id), 7000) + 1 FROM quality_check), $1, $2, $3)`,
};

const TABLES = ['farm', 'milk_batch', 'cheese_wheel', 'aging_record', 'quality_check'];

// ---------- Pages ----------
app.get('/', page('Home', async () => {
  // On Vercel, public/ is served by the CDN, not visible to this function, so let the browser decide.
  const diagram = `<img src="/diagram.svg" alt="ER diagram"
  onerror="this.outerHTML='<p><i>Export the .drawio file to public/diagram.svg (draw.io: File → Export as → SVG) to show the ER diagram here.</i></p>'">`;
  let body = `<p>Tracks Parmigiano wheels from farm milk through production, aging and inspection.
Every page shows the SQL query behind it (click “SQL”).</p>
<h3>ER diagram</h3>${diagram}
<ul>
<li><a href="/wheels">Wheels &amp; current stage</a> — CASE + EXISTS (Q5)</li>
<li><a href="/wheel?id=5001">Wheel detail</a> — JOINs, scalar subquery, ORDER BY / LIMIT (Q1–Q4)</li>
<li><a href="/alerts">Alerts</a> — WHERE, IS NULL, BETWEEN / NOT BETWEEN (Q6–Q7)</li>
<li><a href="/reports">Reports</a> — LEFT JOIN, GROUP BY, COUNT, correlated subquery (Q8–Q9)</li>
<li><a href="/trace?batch=101">Trace a milk batch</a> — LEFT JOIN with filter (Q10)</li>
<li><a href="/update">Update data</a> — UPDATE, INSERT, CHECK / FOREIGN KEY constraints</li>
</ul>
<h3>All tables</h3>`;
  for (const t of TABLES) body += await section(t, `SELECT * FROM ${t}`, [], t !== 'farm' && t !== 'milk_batch');
  return body;
}));

app.get('/wheels', page('Wheels and current stage', async () =>
  section('Q5. Every wheel and the stage it is currently in', Q.q5)));

app.get('/wheel', page('Wheel lookup', async (req) => {
  const wheels = await query('SELECT wheel_id FROM cheese_wheel ORDER BY wheel_id');
  const id = req.query.id ? Number(req.query.id) : null;
  let body = `<form>Wheel: <select name="id">${wheels
    .map((w) => `<option${w.wheel_id === id ? ' selected' : ''}>${w.wheel_id}</option>`)
    .join('')}</select> <button>Look up</button></form>`;
  if (!id) return body;
  body += await section('Q1. Basic view', Q.q1, [id], false);
  body += await section('Q2. Production history', Q.q2, [id], false);
  body += await section('Q3. Aging history (newest first)', Q.q3, [id], false);
  body += await section('Q4. Inspection history', Q.q4, [id], false);
  return body;
}));

app.get('/alerts', page('Alerts', async () =>
  (await section('Q6. Still aging and not flipped/brushed in over 7 days', Q.q6)) +
  (await section('Q7. Aging rooms outside target range (humidity 80–90%, 16–20 °C)', Q.q7))));

app.get('/reports', page('Reports', async () =>
  (await section('Q8. Wheels produced per farm', Q.q8)) +
  (await section("Q9. Wheels per final grade (latest inspection)", Q.q9))));

app.get('/trace', page('Trace a milk batch', async (req) => {
  const batches = await query(
    `SELECT m.milk_batch_id, f.farm_name, m.collection_date
     FROM milk_batch m JOIN farm f ON f.farm_id = m.farm_id ORDER BY m.milk_batch_id`);
  const batch = req.query.batch ? Number(req.query.batch) : null;
  let body = `<form>Batch: <select name="batch">${batches
    .map((b) => `<option value="${b.milk_batch_id}"${b.milk_batch_id === batch ? ' selected' : ''}>${b.milk_batch_id} — ${esc(b.farm_name)}, ${b.collection_date}</option>`)
    .join('')}</select> <button>Trace</button></form>`;
  if (batch) body += await section(`Q10. Every wheel made from batch ${batch} and its grade`, Q.q10, [batch]);
  return body;
}));

async function updatePage(message = '', isError = false) {
  const wheels = await query('SELECT wheel_id FROM cheese_wheel ORDER BY wheel_id');
  const opts = wheels.map((w) => `<option>${w.wheel_id}</option>`).join('');
  const sqlBox = (sql) => `<details><summary>SQL</summary><pre>${esc(sql.trim())}</pre></details>`;
  return `${message ? `<p class="${isError ? 'error' : 'ok'}">${esc(message)}</p>` : ''}
<fieldset><legend>Record a flip / brush</legend>
<form method="post" action="/update/flip">Wheel: <select name="wheel_id">${opts}</select> <button>Flipped &amp; brushed</button></form>
${sqlBox(Q.flip)}</fieldset>
<fieldset><legend>Finish aging</legend>
<form method="post" action="/update/end">Wheel: <select name="wheel_id">${opts}</select>
End date: <input type="date" name="end_date" required> <button>End aging</button></form>
<p><small>Try a date before the aging start date to see the CHECK constraint reject it.</small></p>
${sqlBox(Q.endAging)}</fieldset>
<fieldset><legend>Add an inspection</legend>
<form method="post" action="/update/inspect">
<label>Wheel: <select name="wheel_id">${opts}</select></label>
<label>Hammer test result: <input name="hammer" required></label>
<label>Final grade: <select name="grade"><option>Parmigiano Reggiano Extra</option><option>Parmigiano Reggiano</option><option>Mezzano</option><option>Rejected</option></select></label>
<button>Add inspection</button></form>
${sqlBox(Q.inspect)}</fieldset>`;
}

app.get('/update', page('Update data', () => updatePage()));

// Runs a write; on success shows the wheel, on failure shows the error on the update page.
const write = (sql, params, emptyMsg) => async (req, res) => {
  try {
    const p = params(req.body);
    const result = await pool.query(sql, p);
    if (result.rowCount === 0) {
      return res.send(layout('Update data', await updatePage(emptyMsg, true)));
    }
    res.redirect(`/wheel?id=${encodeURIComponent(p[0])}`);
  } catch (err) {
    res.status(400).send(layout('Update data', await updatePage(`Rejected by the database: ${err.message}`, true)));
  }
};

app.post('/update/flip', write(Q.flip, (b) => [Number(b.wheel_id)], 'That wheel has no aging record that is still open.'));
app.post('/update/end', write(Q.endAging, (b) => [Number(b.wheel_id), b.end_date], 'That wheel has no aging record that is still open.'));
app.post('/update/inspect', write(Q.inspect, (b) => [Number(b.wheel_id), b.hammer, b.grade], 'Nothing inserted.'));

// Vercel runs the exported app as a serverless function; locally we start a server.
if (!process.env.VERCEL) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Parmesan DB running at http://localhost:${port}`));
}

export default app;
