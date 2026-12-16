import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {setupDb, Browser, appClient, ownerClient, lastMailTo, linkFrom, PW, registerVerified, createStudent, inviteAndAccept} from './helpers.ts';
import type {FastifyInstance} from 'fastify';

let app: FastifyInstance;
before(async () => { await setupDb(); app = await (await import('../src/app.ts')).buildApp({authRateMax: 1000}); });
after(async () => { await app.close(); (await import('../src/db.ts')).pool.end(); });

const world: Record<string, any> = {};

test('preparación: dos academias y un profesor particular', async () => {
  world.adminA = await registerVerified(app, 'admin-a@a.es', 'academy', 'Admin A');
  world.adminB = await registerVerified(app, 'admin-b@b.es', 'academy', 'Admin B');
  world.private = await registerVerified(app, 'prof@p.es', 'private', 'Marta Particular');
  world.stA = await createStudent(world.adminA, 'Lucía A');
  world.stA2 = await createStudent(world.adminA, 'Pablo A');
  world.stB = await createStudent(world.adminB, 'Nuria B');
  world.stP = await createStudent(world.private, 'Lucía P');
});

test('A no puede ver, editar, invitar ni dar de baja nada de B (y viceversa) alterando IDs', async () => {
  const a = world.adminA as Browser, b = world.adminB as Browser;
  // B invita a un familiar a su alumno y A intenta manipularlo
  const fam = await inviteAndAccept(app, b, `/app/alumnos/${world.stB}`, {email: 'fam-b@b.es', role: 'family', studentId: world.stB}, 'Familia B');
  const c = await ownerClient();
  const memB = (await c.query("SELECT id FROM memberships WHERE role='family' AND student_id=$1", [world.stB])).rows[0].id;
  await b.submit(`/app/alumnos/${world.stB}`, '/app/invitaciones', {email: 'pend@b.es', role: 'student', studentId: world.stB});
  const invB = (await c.query("SELECT id FROM invitations WHERE email='pend@b.es'")).rows[0].id;
  await c.end();

  assert.equal((await a.get(`/app/alumnos/${world.stB}`)).statusCode, 404);
  assert.equal((await a.get(`/app/alumnos/${world.stB}/editar`)).statusCode, 404);
  const own = await a.get('/app/alumnos/nuevo');
  const tok = a.csrfFrom(own.body);
  assert.equal((await a.req('POST', `/app/alumnos/${world.stB}/editar`, {_csrf: tok, fullName: 'Hackeado'})).statusCode, 404);
  assert.equal((await a.req('POST', '/app/invitaciones', {_csrf: tok, email: 'espia@a.es', role: 'family', studentId: world.stB})).statusCode, 404);
  assert.equal((await a.req('POST', `/app/personas/${memB}/baja`, {_csrf: tok})).statusCode, 404);
  assert.equal((await a.req('POST', `/app/invitaciones/${invB}/anular`, {_csrf: tok})).statusCode, 404);
  const list = await a.get('/app/alumnos');
  assert.ok(list.body.includes('Lucía A') && !list.body.includes('Nuria B'));
  assert.ok(!(await a.get('/app/personas')).body.includes('fam-b@b.es'));
  // y nada cambió en B
  const c2 = await ownerClient();
  assert.equal((await c2.query('SELECT full_name FROM students WHERE id=$1', [world.stB])).rows[0].full_name, 'Nuria B');
  assert.equal((await c2.query('SELECT status FROM memberships WHERE id=$1', [memB])).rows[0].status, 'active');
  assert.equal((await c2.query('SELECT revoked_at FROM invitations WHERE id=$1', [invB])).rows[0].revoked_at, null);
  await c2.end();
  // la familia de B tampoco ve A
  assert.equal((await fam.guest.get(`/app/alumnos/${world.stA}`)).statusCode, 404);
  // profesor particular no ve alumnos de academias
  assert.equal((await (world.private as Browser).get(`/app/alumnos/${world.stA}`)).statusCode, 404);
});

test('RLS: aunque el código olvidase un filtro, la base de datos no devuelve filas de otro espacio', async t => {
  const c = await ownerClient();
  const ws = (await c.query("SELECT workspace_id FROM students WHERE id=$1", [world.stA])).rows[0].workspace_id;
  const wsB = (await c.query("SELECT workspace_id FROM students WHERE id=$1", [world.stB])).rows[0].workspace_id;
  await c.end();
  const db = await appClient();
  t.after(() => db.end());
  // sin contexto: no se ve nada
  assert.equal((await db.query('SELECT count(*)::int n FROM students')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int n FROM memberships')).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int n FROM invitations')).rows[0].n, 0);
  // con el contexto de B: solo B, sin filtro alguno en la consulta
  await db.query('BEGIN'); await db.query("SELECT set_config('app.workspace_id',$1,true)", [wsB]);
  const names = (await db.query('SELECT full_name FROM students')).rows.map(r => r.full_name);
  assert.deepEqual(names, ['Nuria B']);
  assert.equal((await db.query('SELECT count(DISTINCT workspace_id)::int n FROM memberships')).rows[0].n, 1);
  assert.equal((await db.query('UPDATE students SET full_name=$1 WHERE id=$2', ['x', world.stA])).rowCount, 0);
  await db.query('SAVEPOINT s1');
  await assert.rejects(db.query('INSERT INTO students(workspace_id,full_name) VALUES($1,$2)', [ws, 'Colado']), /row-level security/);
  await db.query('ROLLBACK TO s1');
  await assert.rejects(db.query('DELETE FROM students WHERE id=$1', [world.stA]), /permission denied/); // el rol de la app no puede borrar alumnos
  await db.query('ROLLBACK');
  // el rol de la aplicación no puede saltarse RLS ni tocar auditoría
  const role = (await db.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user")).rows[0];
  assert.deepEqual(role, {rolsuper: false, rolbypassrls: false});
  await assert.rejects(db.query('UPDATE audit_log SET action=$1', ['x']), /permission denied/);
  await assert.rejects(db.query('DELETE FROM audit_log'), /permission denied/);
});

test('la base de datos impide referencias cruzadas entre espacios y roles incoherentes', async () => {
  const c = await ownerClient();
  const wsB = (await c.query("SELECT workspace_id FROM students WHERE id=$1", [world.stB])).rows[0].workspace_id;
  const u = (await c.query("SELECT id FROM users WHERE email='admin-a@a.es'")).rows[0].id;
  // membresía de alumno del espacio B apuntando a un alumno del espacio A
  await assert.rejects(c.query("INSERT INTO memberships(workspace_id,workspace_kind,user_id,role,student_id) VALUES($1,'academy',$2,'student',$3)", [wsB, u, world.stA]), /foreign key/);
  // profesor de academia en un espacio particular
  const wsP = (await c.query("SELECT workspace_id FROM students WHERE id=$1", [world.stP])).rows[0].workspace_id;
  await assert.rejects(c.query("INSERT INTO memberships(workspace_id,workspace_kind,user_id,role) VALUES($1,'private',$2,'academy_teacher')", [wsP, u]), /check/);
  // alumno sin ficha
  await assert.rejects(c.query("INSERT INTO memberships(workspace_id,workspace_kind,user_id,role) VALUES($1,'academy',$2,'student')", [wsB, u]), /check/);
  await c.end();
});

test('roles: alumno y familiar solo ven su propio alumno; no gestionan nada', async () => {
  const a = world.adminA as Browser;
  const stu = await inviteAndAccept(app, a, `/app/alumnos/${world.stA}`, {email: 'lucia@a.es', role: 'student', studentId: world.stA}, 'Lucía Alumna');
  const fam = await inviteAndAccept(app, a, `/app/alumnos/${world.stA}`, {email: 'madre@a.es', role: 'family', studentId: world.stA}, 'Madre de Lucía');
  for (const g of [stu.guest, fam.guest]) {
    assert.equal((await g.get(`/app/alumnos/${world.stA}`)).statusCode, 200);
    assert.equal((await g.get(`/app/alumnos/${world.stA2}`)).statusCode, 404, 'otro alumno del mismo espacio');
    assert.equal((await g.get('/app/alumnos')).statusCode, 403);
    assert.equal((await g.get('/app/personas')).statusCode, 403);
    assert.equal((await g.get('/app/alumnos/nuevo')).statusCode, 403);
    assert.equal((await g.get(`/app/alumnos/${world.stA}/editar`)).statusCode, 403);
    const t = g.csrfFrom((await g.get('/app')).body || (await g.get('/app/cuenta')).body) || g.csrfFrom((await g.get('/app/cuenta')).body);
    assert.equal((await g.req('POST', '/app/alumnos', {_csrf: t, fullName: 'Nuevo'})).statusCode, 403);
    assert.equal((await g.req('POST', '/app/invitaciones', {_csrf: t, email: 'x@x.es', role: 'family', studentId: world.stA})).statusCode, 403);
    const detail = (await g.get(`/app/alumnos/${world.stA}`)).body;
    assert.ok(!detail.includes('Accesos de') && !detail.includes('madre@a.es'), 'sin datos de otros accesos');
  }
  const famHome = (await fam.guest.get('/app')).body;
  assert.match(famHome, /Lucía A/); assert.ok(!famHome.includes('Pablo A'));
});

test('profesor de academia: sin grupos no ve ningún alumno; no puede invitar ni gestionar', async () => {
  const a = world.adminA as Browser;
  const t = await inviteAndAccept(app, a, '/app/personas', {email: 'doc@a.es', role: 'academy_teacher'}, 'Docente A');
  const g = t.guest;
  assert.equal((await g.get('/app/alumnos')).statusCode, 403);
  assert.equal((await g.get(`/app/alumnos/${world.stA}`)).statusCode, 404);
  assert.equal((await g.get('/app/personas')).statusCode, 403);
  assert.match((await g.get('/app')).body, /no tienes grupos|Todavía no tienes grupos/i);
  const tok = g.csrfFrom((await g.get('/app/cuenta')).body);
  assert.equal((await g.req('POST', '/app/invitaciones', {_csrf: tok, email: 'otro@a.es', role: 'academy_teacher'})).statusCode, 403);
  world.teacherA = g;
});

test('el profesor particular no puede invitar docentes de academia; la academia no mezcla roles', async () => {
  const p = world.private as Browser;
  const t = p.csrfFrom((await p.get('/app/alumnos/nuevo')).body);
  assert.equal((await p.req('POST', '/app/invitaciones', {_csrf: t, email: 'doc@p.es', role: 'academy_teacher'})).statusCode, 403);
  assert.equal((await p.req('POST', '/app/invitaciones', {_csrf: t, email: 'doc@p.es', role: 'private_teacher'})).statusCode, 403);
  const c = await ownerClient();
  assert.equal((await c.query("SELECT count(*)::int n FROM invitations WHERE email='doc@p.es'")).rows[0].n, 0);
  await c.end();
});

test('invitaciones: un solo uso, caducan, se anulan y están ligadas al correo', async () => {
  const a = world.adminA as Browser;
  // un solo uso
  const {link} = await inviteAndAccept(app, a, '/app/personas', {email: 'uno@a.es', role: 'academy_teacher'}, 'Uno');
  const again = new Browser(app);
  assert.equal((await again.get(link)).statusCode, 410);
  assert.equal((await again.submit('/entrar', link, {name: 'Otro', password: PW, terms: '1'})).statusCode, 410);
  // caducada
  await a.submit('/app/personas', '/app/invitaciones', {email: 'cad@a.es', role: 'academy_teacher'});
  const lk = linkFrom(await lastMailTo('cad@a.es', '%invitado%'), '/invitacion/');
  const c = await ownerClient();
  await c.query("UPDATE invitations SET expires_at=now()-interval '1 second' WHERE email='cad@a.es'");
  assert.equal((await again.get(lk)).statusCode, 410);
  // anulada
  await a.submit('/app/personas', '/app/invitaciones', {email: 'anu@a.es', role: 'academy_teacher'});
  const lk2 = linkFrom(await lastMailTo('anu@a.es', '%invitado%'), '/invitacion/');
  const invId = (await c.query("SELECT id FROM invitations WHERE email='anu@a.es' AND revoked_at IS NULL")).rows[0].id;
  assert.equal((await a.submit('/app/personas', `/app/invitaciones/${invId}/anular`, {})).statusCode, 302);
  assert.equal((await again.get(lk2)).statusCode, 410);
  // un token inventado
  assert.equal((await again.get('/invitacion/' + 'a'.repeat(43))).statusCode, 410);
  // un usuario ya registrado con otro correo no puede aceptar una invitación ajena
  await a.submit('/app/personas', '/app/invitaciones', {email: 'ajena@a.es', role: 'academy_teacher'});
  const lk3 = linkFrom(await lastMailTo('ajena@a.es', '%invitado%'), '/invitacion/');
  const intruso = world.adminB as Browser;
  const r = await intruso.submit('/app/cuenta', lk3, {name: 'X', password: PW, terms: '1'});
  assert.ok([400, 401].includes(r.statusCode));
  assert.equal((await c.query("SELECT count(*)::int n FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email='admin-b@b.es'")).rows[0].n, 1);
  // un correo ya existente pide iniciar sesión (no crea otra cuenta)
  await a.submit('/app/personas', '/app/invitaciones', {email: 'prof@p.es', role: 'academy_teacher'});
  const lk4 = linkFrom(await lastMailTo('prof@p.es', '%invitado%'), '/invitacion/');
  assert.match((await new Browser(app).get(lk4)).body, /Inicia sesión/);
  // el profesor particular acepta con su sesión: ahora tiene dos espacios
  const p = world.private as Browser;
  assert.equal((await p.submit('/app/cuenta', lk4, {})).statusCode, 302);
  assert.match((await p.get('/app/cuenta')).body, /Cambiar de espacio/);
  await c.end();
});

test('dar de baja corta el acceso al instante y desvincula la sesión', async () => {
  const a = world.adminA as Browser, g = world.teacherA as Browser;
  assert.equal((await g.get('/app')).statusCode, 200);
  const c = await ownerClient();
  const m = (await c.query("SELECT m.id FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email='doc@a.es'")).rows[0].id;
  assert.equal((await a.submit('/app/personas', `/app/personas/${m}/baja`, {})).statusCode, 302);
  assert.match((await g.get('/app')).body, /Sin espacio activo/);
  // el administrador no puede darse de baja a sí mismo ni a otro administrador
  const self = (await c.query("SELECT m.id FROM memberships m JOIN users u ON u.id=m.user_id WHERE u.email='admin-a@a.es'")).rows[0].id;
  assert.equal((await a.submit('/app/personas', `/app/personas/${self}/baja`, {})).statusCode, 403);
  await c.end();
});

test('cambio de espacio solo a espacios propios', async () => {
  const p = world.private as Browser;
  const c = await ownerClient();
  const wsB = (await c.query("SELECT workspace_id FROM students WHERE id=$1", [world.stB])).rows[0].workspace_id;
  await c.end();
  assert.equal((await p.submit('/app/cuenta', '/app/espacio', {workspaceId: wsB})).statusCode, 404);
});

test('persistencia entre dispositivos: otra sesión nueva ve los mismos datos', async () => {
  const other = new Browser(app);
  assert.equal((await other.submit('/entrar', '/entrar', {email: 'admin-a@a.es', password: PW})).statusCode, 302);
  const l = await other.get('/app/alumnos');
  assert.ok(l.body.includes('Lucía A') && l.body.includes('Pablo A'));
});

test('auditoría: queda registro sin contenido personal', async () => {
  const c = await ownerClient();
  const r = await c.query("SELECT action FROM audit_log WHERE action IN ('student.created','invitation.created','invitation.accepted','member.revoked','workspace.created')");
  assert.ok(r.rowCount! >= 10);
  const cols = (await c.query("SELECT column_name FROM information_schema.columns WHERE table_name='audit_log'")).rows.map(x => x.column_name);
  assert.ok(!cols.includes('payload') && !cols.includes('email'));
  await c.end();
});
