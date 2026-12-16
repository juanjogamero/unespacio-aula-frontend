import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {setupDb, Browser, lastMailTo, linkFrom, ownerClient, PW, registerVerified} from './helpers.ts';
import type {FastifyInstance} from 'fastify';

let app: FastifyInstance;
before(async () => { await setupDb(); app = await (await import('../src/app.ts')).buildApp({authRateMax: 1000}); });
after(async () => { await app.close(); (await import('../src/db.ts')).pool.end(); });

test('el registro exige verificar el correo antes de entrar', async () => {
  const b = new Browser(app);
  const r = await b.submit('/registro', '/registro', {name: 'Marta Gómez', email: 'marta@example.com', password: PW, kind: 'private', workspaceName: 'Refuerzo Marta', terms: '1'});
  assert.equal(r.statusCode, 200);
  const early = await b.submit('/entrar', '/entrar', {email: 'marta@example.com', password: PW});
  assert.equal(early.statusCode, 401);
  assert.match(early.body, /Confirma tu correo/);
  assert.equal((await b.get('/app')).statusCode, 302);
  const link = linkFrom(await lastMailTo('marta@example.com', '%Confirma%'), '/verificar');
  assert.equal((await b.get(link)).statusCode, 200);
  assert.equal((await b.get(link)).statusCode, 400, 'el enlace de verificación es de un solo uso');
  const ok = await b.submit('/entrar', '/entrar', {email: 'MARTA@example.com', password: PW});
  assert.equal(ok.statusCode, 302);
  const home = await b.get('/app');
  assert.equal(home.statusCode, 200);
  assert.match(home.body, /Añade tu primer alumno/);
});

test('registrar un correo existente no revela que existe y avisa al titular', async () => {
  const b = new Browser(app);
  const r = await b.submit('/registro', '/registro', {name: 'Otra Persona', email: 'marta@example.com', password: PW, kind: 'academy', workspaceName: 'Intento', terms: '1'});
  assert.equal(r.statusCode, 200);
  assert.match(r.body, /Revisa tu correo/);
  assert.match((await lastMailTo('marta@example.com', '%Ya tienes%'))!, /ya existe/);
  const c = await ownerClient();
  assert.equal((await c.query("SELECT count(*)::int n FROM workspaces WHERE name='Intento'")).rows[0].n, 0);
  await c.end();
});

test('validaciones de registro: contraseña débil, sin términos, correo inválido', async () => {
  const b = new Browser(app);
  const base = {name: 'Ana Ruiz', email: 'ana@example.com', password: PW, kind: 'private', workspaceName: 'Ana', terms: '1'};
  for (const [patch, re] of [[{password: 'corta'}, /10 caracteres/], [{terms: ''}, /privacidad/], [{email: 'no-es-correo'}, /correo válido/], [{password: 'aaaaaaaaaaaa'}, /fácil/]] as const) {
    const r = await b.submit('/registro', '/registro', {...base, ...patch});
    assert.equal(r.statusCode, 400); assert.match(r.body, re);
  }
});

test('recuperación: enlace de un solo uso, cierra sesiones y no revela cuentas', async () => {
  const b = await registerVerified(app, 'rec@example.com', 'private');
  assert.equal((await b.get('/app')).statusCode, 200);
  const other = new Browser(app);
  const unknown = await other.submit('/recuperar', '/recuperar', {email: 'nadie@example.com'});
  assert.match(unknown.body, /Revisa tu correo/);
  assert.equal(await lastMailTo('nadie@example.com'), undefined);
  const known = await other.submit('/recuperar', '/recuperar', {email: 'rec@example.com'});
  assert.match(known.body, /Revisa tu correo/);
  const link = linkFrom(await lastMailTo('rec@example.com', '%Restablece%'), '/restablecer');
  const weak = await other.submit(link, '/restablecer', {token: new URL('http://x' + link).searchParams.get('token')!, password: 'corta'});
  assert.equal(weak.statusCode, 400);
  const done = await other.submit(link, '/restablecer', {token: new URL('http://x' + link).searchParams.get('token')!, password: 'Otra-clave-larga-99'});
  assert.equal(done.statusCode, 200);
  assert.equal((await b.get('/app')).statusCode, 302, 'la sesión anterior queda cerrada');
  assert.equal((await other.get(link)).statusCode, 400, 'el enlace ya no sirve');
  assert.equal((await other.submit('/entrar', '/entrar', {email: 'rec@example.com', password: PW})).statusCode, 401);
  assert.equal((await other.submit('/entrar', '/entrar', {email: 'rec@example.com', password: 'Otra-clave-larga-99'})).statusCode, 302);
});

test('un enlace de recuperación caducado no funciona', async () => {
  await registerVerified(app, 'cad@example.com', 'private');
  const b = new Browser(app);
  await b.submit('/recuperar', '/recuperar', {email: 'cad@example.com'});
  const c = await ownerClient();
  await c.query("UPDATE auth_tokens SET expires_at=now()-interval '1 minute' WHERE purpose='reset_password'");
  await c.end();
  const link = linkFrom(await lastMailTo('cad@example.com', '%Restablece%'), '/restablecer');
  assert.equal((await b.get(link)).statusCode, 400);
});

test('bloqueo temporal tras 5 intentos fallidos, incluso con la contraseña correcta', async () => {
  await registerVerified(app, 'lock@example.com', 'private');
  const b = new Browser(app);
  for (let i = 0; i < 5; i++) assert.equal((await b.submit('/entrar', '/entrar', {email: 'lock@example.com', password: 'mala-mala-mala'})).statusCode, 401);
  assert.equal((await b.submit('/entrar', '/entrar', {email: 'lock@example.com', password: PW})).statusCode, 401);
});

test('CSRF: se rechaza un POST sin token, con token ajeno o con origen cruzado', async () => {
  const b = await registerVerified(app, 'csrf@example.com', 'private');
  assert.equal((await b.req('POST', '/app/alumnos', {fullName: 'Intruso', level: ''})).statusCode, 403);
  assert.equal((await b.req('POST', '/app/alumnos', {_csrf: 'x'.repeat(43), fullName: 'Intruso'})).statusCode, 403);
  const page = await b.get('/app/alumnos/nuevo');
  assert.equal((await b.req('POST', '/app/alumnos', {_csrf: b.csrfFrom(page.body), fullName: 'Intruso'}, {'sec-fetch-site': 'cross-site'})).statusCode, 403);
  assert.equal((await b.req('POST', '/salir', {})).statusCode, 403);
});

test('cookies de sesión HttpOnly + SameSite y cabeceras de seguridad', async () => {
  const b = new Browser(app);
  await registerVerified(app, 'hdr@example.com', 'private');
  const page = await b.get('/entrar');
  const r = await b.req('POST', '/entrar', {_csrf: b.csrfFrom(page.body), email: 'hdr@example.com', password: PW});
  const sid = ([] as string[]).concat(r.headers['set-cookie'] as string[]).find(c => c.startsWith('aula_sid='))!;
  assert.match(sid, /HttpOnly/); assert.match(sid, /SameSite=Lax/);
  const h = (await b.get('/app')).headers;
  assert.match(String(h['content-security-policy']), /default-src 'self'/);
  assert.equal(h['x-content-type-options'], 'nosniff');
  assert.match(String(h['cache-control']), /no-store/);
  const c = await ownerClient();
  const row = (await c.query('SELECT token_hash FROM sessions LIMIT 1')).rows[0];
  assert.equal(row.token_hash.length, 64, 'solo se guarda el hash de la sesión');
  await c.end();
});

test('las contraseñas se guardan con Argon2id', async () => {
  const c = await ownerClient();
  const r = await c.query("SELECT password_hash FROM users WHERE email='marta@example.com'");
  assert.match(r.rows[0].password_hash, /^\$argon2id\$/);
  await c.end();
});

test('salud y XSS: el contenido de usuario se escapa', async () => {
  assert.equal((await app.inject('/salud')).statusCode, 200);
  const b = await registerVerified(app, 'xss@example.com', 'private', 'Ana <script>alert(1)</script>');
  const home = await b.get('/app');
  assert.ok(!home.body.includes('<script>alert(1)</script>'));
  assert.match(home.body, /&lt;script&gt;/);
});

test('limitación de intentos: las rutas de acceso devuelven 429 al abusar', async () => {
  const limited = await (await import('../src/app.ts')).buildApp({authRateMax: 3});
  const b = new Browser(limited);
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await b.submit('/entrar', '/entrar', {email: 'x@example.com', password: 'mala-mala-mala'})).statusCode);
  assert.ok(codes.includes(429), codes.join());
  await limited.close();
});
