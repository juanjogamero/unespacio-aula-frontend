import pg from 'pg';
import type {FastifyInstance} from 'fastify';

const OWNER = process.env.TEST_OWNER_URL ?? 'postgres://aula_owner:dev@localhost:5432';
export const DB_NAME = 'aula_test';
process.env.DATABASE_URL = `postgres://aula_app:testapp@localhost:5432/${DB_NAME}`;
process.env.PUBLIC_URL = 'http://localhost:3000';

export async function setupDb() {
  const admin = new pg.Client({connectionString: `${OWNER}/postgres`});
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${DB_NAME}`);
  await admin.end();
  const {migrate} = await import('../src/migrate.ts');
  await migrate(`${OWNER}/${DB_NAME}`, 'testapp');
}
export const ownerClient = async () => { const c = new pg.Client({connectionString: `${OWNER}/${DB_NAME}`}); await c.connect(); return c; };
export const appClient = async () => { const c = new pg.Client({connectionString: process.env.DATABASE_URL}); await c.connect(); return c; };

export class Browser {
  jar = new Map<string, string>();
  constructor(public app: FastifyInstance) {}
  private cookies() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async req(method: 'GET' | 'POST', url: string, form?: Record<string, string>, headers: Record<string, string> = {}) {
    const res = await this.app.inject({method, url, headers: {cookie: this.cookies(), ...(form ? {'content-type': 'application/x-www-form-urlencoded'} : {}), ...headers},
      payload: form ? new URLSearchParams(form).toString() : undefined});
    const sc = res.headers['set-cookie'];
    for (const c of ([] as string[]).concat(sc ?? [])) {
      const [kv] = c.split(';'); const i = kv!.indexOf('=');
      const name = kv!.slice(0, i), val = kv!.slice(i + 1);
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c) || val === '') this.jar.delete(name); else this.jar.set(name, val);
    }
    return res;
  }
  get = (url: string) => this.req('GET', url);
  csrfFrom(body: string) { return /name="_csrf" value="([^"]+)"/.exec(body)?.[1] ?? ''; }
  /** GET de la página (para obtener el token CSRF) y POST con él. */
  async submit(formPage: string, action: string, data: Record<string, string>, headers: Record<string, string> = {}) {
    const page = await this.get(formPage);
    return this.req('POST', action, {_csrf: this.csrfFrom(page.body), ...data}, headers);
  }
}

export async function lastMailTo(email: string, subjectLike = '%') {
  const c = await ownerClient();
  const r = await c.query('SELECT body FROM email_outbox WHERE to_email=$1 AND subject ILIKE $2 ORDER BY id DESC LIMIT 1', [email, subjectLike]);
  await c.end();
  return r.rows[0]?.body as string | undefined;
}
export const linkFrom = (body: string | undefined, prefix: string) => {
  const m = new RegExp(`http://localhost:3000(${prefix}[^\\s]+)`).exec(body ?? '');
  if (!m) throw new Error('enlace no encontrado en el correo');
  return m[1]!;
};

export const PW = 'Clave-muy-larga-77';
export async function registerVerified(app: FastifyInstance, email: string, kind: 'private' | 'academy', name = 'Marta Gómez') {
  const b = new Browser(app);
  const r = await b.submit('/registro', '/registro', {name, email, password: PW, kind, workspaceName: kind === 'academy' ? 'Academia Sol' : 'Refuerzo Marta', terms: '1'});
  if (r.statusCode !== 200) throw new Error('registro falló: ' + r.statusCode + r.body.slice(0, 300));
  await b.get(linkFrom(await lastMailTo(email, '%Confirma%'), '/verificar'));
  const l = await b.submit('/entrar', '/entrar', {email, password: PW});
  if (l.statusCode !== 302) throw new Error('login falló');
  return b;
}
export async function createStudent(b: Browser, fullName: string, level = '2.º ESO') {
  const r = await b.submit('/app/alumnos/nuevo', '/app/alumnos', {fullName, level});
  const id = /\/app\/alumnos\/([0-9a-f-]{36})/.exec(String(r.headers.location))?.[1];
  if (!id) throw new Error('alumno no creado: ' + r.statusCode);
  return id;
}
/** Invita y acepta devolviendo el navegador ya con sesión del invitado. */
export async function inviteAndAccept(app: FastifyInstance, inviter: Browser, formPage: string, data: Record<string, string>, name: string) {
  const r = await inviter.submit(formPage, '/app/invitaciones', data);
  if (r.statusCode !== 302) throw new Error('invitación falló: ' + r.statusCode + r.body.slice(0, 200));
  const link = linkFrom(await lastMailTo(data.email!.toLowerCase(), '%invitado%'), '/invitacion/');
  const guest = new Browser(app);
  const a = await guest.submit(link, link, {name, password: PW, terms: '1'});
  if (a.statusCode !== 302) throw new Error('aceptar falló: ' + a.statusCode + a.body.slice(0, 300));
  return {guest, link};
}
