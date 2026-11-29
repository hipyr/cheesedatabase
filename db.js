import pg from 'pg';
import { existsSync, readFileSync } from 'node:fs';

// Return DATE columns as 'YYYY-MM-DD' strings and DECIMAL columns as numbers.
pg.types.setTypeParser(1082, (v) => v);              // DATE
pg.types.setTypeParser(1700, (v) => Number(v));      // NUMERIC / DECIMAL
pg.types.setTypeParser(20, (v) => Number(v));        // BIGINT (COUNT(*))

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);

// Supabase requires SSL. Its server certificate is signed by Supabase's own CA,
// so we verify it against that CA (download it from the Supabase dashboard).
// Either paste the certificate text into SUPABASE_CA_PEM (used on Vercel),
// or save the file as ./prod-ca-2021.crt (or point SUPABASE_CA_CERT at it).
const caPath = process.env.SUPABASE_CA_CERT || 'prod-ca-2021.crt';
let ssl = false;
if (!isLocal) {
  const ca = process.env.SUPABASE_CA_PEM || (existsSync(caPath) && readFileSync(caPath, 'utf8'));
  if (!ca) {
    console.error(`Supabase SSL certificate not found. Download it from
Project Settings → Database → SSL Configuration → Download certificate, then either
save it as "${caPath}" or put its text in the SUPABASE_CA_PEM environment variable.`);
    process.exit(1);
  }
  ssl = { ca };
}

// Leave ?sslmode=... out of DATABASE_URL; it would override the ssl setting below.
export const pool = new pg.Pool({ connectionString: url, ssl });

export async function query(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows;
}
