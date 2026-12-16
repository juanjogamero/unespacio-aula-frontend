import {readdirSync, readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';

/** Aplica migraciones con el rol propietario (MIGRATION_DATABASE_URL) y crea el rol de aplicación. */
export async function migrate(ownerUrl: string, appPassword: string, dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations')) {
  const c = new pg.Client({connectionString: ownerUrl});
  await c.connect();
  try {
    const exists = await c.query("SELECT 1 FROM pg_roles WHERE rolname='aula_app'");
    const pw = appPassword.replace(/'/g, "''");
    if (!exists.rowCount) await c.query(`CREATE ROLE aula_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${pw}'`);
    else await c.query(`ALTER ROLE aula_app PASSWORD '${pw}'`);
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
    const applied: string[] = [];
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(readFileSync(join(dir, f), 'utf8'));
        await c.query('INSERT INTO schema_migrations(name) VALUES($1)', [f]);
        await c.query('COMMIT');
        applied.push(f);
      } catch (e) { await c.query('ROLLBACK'); throw e; }
    }
    return applied;
  } finally { await c.end(); }
}

if (process.argv[1] && /migrate\.(ts|js)$/.test(process.argv[1])) {
  const owner = process.env.MIGRATION_DATABASE_URL, pw = process.env.APP_DB_PASSWORD;
  if (!owner || !pw) { console.error('Faltan MIGRATION_DATABASE_URL y APP_DB_PASSWORD'); process.exit(1); }
  migrate(owner, pw).then(a => console.log('Migraciones aplicadas:', a.length ? a.join(', ') : 'ninguna nueva')).catch(e => { console.error(e); process.exit(1); });
}
