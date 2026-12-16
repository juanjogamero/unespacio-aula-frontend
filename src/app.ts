import Fastify, {type FastifyReply, type FastifyRequest} from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fstatic from '@fastify/static';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {config, isSecure} from './config.ts';
import {pool, tx} from './db.ts';
import * as svc from './services.ts';
import {AppError} from './services.ts';
import * as sec from './security.ts';
import * as v from './views/pages.ts';
import {staff, canManageStudents} from './policy.ts';

declare module 'fastify' { interface FastifyRequest { session: svc.Session | null; csrfToken: string } }

const SID = 'aula_sid', ANON = 'aula_anon';
const cookieOpts = {path: '/', httpOnly: true, sameSite: 'lax' as const, secure: isSecure};
const body = (r: FastifyRequest) => ((r.body ?? {}) as Record<string, string | undefined>);
const str = (x: unknown) => (typeof x === 'string' ? x : '');

export async function buildApp(opts: {authRateMax?: number} = {}) {
  const app = Fastify({logger: config.production ? {level: 'info', redact: ['req.headers.cookie']} : false, trustProxy: config.trustProxy, bodyLimit: 64 * 1024});
  await app.register(cookie);
  await app.register(formbody);
  await app.register(helmet, {
    contentSecurityPolicy: {directives: {defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:'], formAction: ["'self'"], frameAncestors: ["'none'"], baseUri: ["'self'"], objectSrc: ["'none'"]}},
    hsts: isSecure ? {maxAge: 15552000, includeSubDomains: true} : false,
    referrerPolicy: {policy: 'same-origin'},
  });
  await app.register(rateLimit, {max: 300, timeWindow: '1 minute'});
  await app.register(fstatic, {root: join(dirname(fileURLToPath(import.meta.url)), '..', 'public'), prefix: '/static/', maxAge: '1h'});

  app.decorateRequest('session', null);
  app.decorateRequest('csrfToken', '');

  app.addHook('onRequest', async (req, reply) => {
    req.session = await svc.getSession(req.cookies[SID]);
    if (req.session) req.csrfToken = req.session.csrf;
    else {
      let t = req.cookies[ANON];
      if (!t || t.length < 20) { t = sec.newToken(); reply.setCookie(ANON, t, {...cookieOpts, maxAge: 7200}); }
      req.csrfToken = t;
    }
    reply.header('Cache-Control', 'no-store');
  });
  app.addHook('preHandler', async (req) => {
    if (req.method !== 'POST') return;
    const site = req.headers['sec-fetch-site'];
    if (site === 'cross-site') throw new AppError(403, 'Petición no permitida.');
    const sent = str(body(req)._csrf);
    if (!sent || !sec.safeEqual(sent, req.csrfToken)) throw new AppError(403, 'La página ha caducado. Vuelve atrás, recárgala e inténtalo de nuevo.');
  });

  app.setErrorHandler((err: unknown, req, reply) => {
    const e = err as {statusCode?: number; message?: string};
    if (err instanceof AppError) return reply.code(err.status).type('text/html').send(v.messagePage(err.status === 404 ? 'No encontrado' : 'No se ha podido completar', err.message, [req.session ? '/app' : '/', 'Volver']));
    if (e.statusCode === 429) return reply.code(429).type('text/html').send(v.messagePage('Demasiados intentos', 'Espera un minuto y vuelve a intentarlo.'));
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).type('text/html').send(v.messagePage('Petición no válida', 'No hemos podido procesar la petición.'));
    req.log.error({err: {message: e.message}}, 'error interno');
    return reply.code(500).type('text/html').send(v.messagePage('Algo ha fallado', 'Hemos tenido un problema. Inténtalo de nuevo en unos minutos.'));
  });
  app.setNotFoundHandler((req, reply) => reply.code(404).type('text/html').send(v.messagePage('No encontrado', 'Esta página no existe.', [req.session ? '/app' : '/', 'Volver'])));

  const page = (reply: FastifyReply, html: string, code = 200) => reply.code(code).type('text/html; charset=utf-8').send(html);
  const need = (req: FastifyRequest, reply: FastifyReply): svc.Session | null => {
    if (!req.session) { reply.redirect('/entrar'); return null; }
    if (req.session.noSpace) { page(reply, v.messagePage('Sin espacio activo', 'Tu cuenta no tiene ningún espacio activo. Pide una invitación a tu profesor o academia.')); return null; }
    return req.session;
  };
  const authLimit = {config: {rateLimit: {max: opts.authRateMax ?? config.authRateMax, timeWindow: '1 minute'}}};
  const setSid = (reply: FastifyReply, token: string) => reply.setCookie(SID, token, {...cookieOpts, maxAge: config.sessionDays * 86400});

  // ---- salud ----
  app.get('/salud', async (_req, reply) => { await pool.query('SELECT 1'); return reply.type('application/json').send({ok: true}); });

  // ---- públicas ----
  app.get('/', async (req, reply) => req.session ? reply.redirect('/app') : page(reply, v.landing()));
  app.get('/privacidad', async (req, reply) => page(reply, v.privacyPage(req.session)));

  app.get('/registro', async (req, reply) => req.session ? reply.redirect('/app') : page(reply, v.signupPage(req.csrfToken)));
  app.post('/registro', authLimit, async (req, reply) => {
    const b = body(req);
    try {
      await svc.signup({name: str(b.name), email: str(b.email), password: str(b.password), kind: str(b.kind) as 'private' | 'academy', workspaceName: str(b.workspaceName), terms: b.terms === '1'});
    } catch (e) {
      if (e instanceof AppError && e.status === 400) return page(reply, v.signupPage(req.csrfToken, {name: str(b.name), email: str(b.email), kind: str(b.kind), workspaceName: str(b.workspaceName)}, e.message), 400);
      throw e;
    }
    return page(reply, v.checkEmailPage());
  });

  app.get('/verificar', async (req, reply) => {
    const ok = await svc.verifyEmail(str((req.query as Record<string, string>).token));
    return ok ? page(reply, v.messagePage('Correo confirmado', 'Ya puedes entrar en tu espacio.', ['/entrar', 'Entrar']))
      : page(reply, v.messagePage('Enlace no válido', 'El enlace ha caducado o ya se usó. Entra con tu correo y contraseña para pedir otro.', ['/entrar', 'Ir a entrar']), 400);
  });
  app.post('/verificar/reenviar', authLimit, async (req, reply) => { await svc.resendVerification(str(body(req).email)); return page(reply, v.checkEmailPage()); });

  app.get('/entrar', async (req, reply) => req.session ? reply.redirect('/app') : page(reply, v.loginPage(req.csrfToken)));
  app.post('/entrar', authLimit, async (req, reply) => {
    const b = body(req), r = await svc.login(str(b.email), str(b.password));
    if (!r.ok) return page(reply, v.loginPage(req.csrfToken, r.reason === 'unverified'
      ? {error: 'Confirma tu correo antes de entrar. Te enviamos un mensaje al registrarte.', email: str(b.email), unverified: true}
      : {error: 'Correo o contraseña incorrectos. Tras varios intentos fallidos la cuenta se bloquea unos minutos.', email: str(b.email)}), 401);
    setSid(reply, r.token);
    return reply.redirect('/app');
  });
  app.post('/salir', async (req, reply) => {
    const t = req.cookies[SID]; if (t) await svc.logout(t);
    reply.clearCookie(SID, {path: '/'});
    return reply.redirect('/entrar');
  });

  app.get('/recuperar', async (req, reply) => page(reply, v.recoverPage(req.csrfToken)));
  app.post('/recuperar', authLimit, async (req, reply) => { await svc.requestReset(str(body(req).email)); return page(reply, v.checkEmailPage()); });
  app.get('/restablecer', async (req, reply) => {
    const token = str((req.query as Record<string, string>).token);
    return (await svc.resetTokenValid(token)) ? page(reply, v.resetPage(req.csrfToken, token))
      : page(reply, v.messagePage('Enlace no válido', 'El enlace ha caducado o ya se usó.', ['/recuperar', 'Pedir otro']), 400);
  });
  app.post('/restablecer', authLimit, async (req, reply) => {
    const b = body(req);
    try { await svc.resetPassword(str(b.token), str(b.password)); }
    catch (e) { if (e instanceof AppError && e.status === 400) return page(reply, v.resetPage(req.csrfToken, str(b.token), e.message), 400); throw e; }
    reply.clearCookie(SID, {path: '/'});
    return page(reply, v.messagePage('Contraseña cambiada', 'Ya puedes entrar con la nueva contraseña. Se han cerrado el resto de sesiones.', ['/entrar', 'Entrar']));
  });

  // ---- invitaciones ----
  app.get('/invitacion/:token', async (req, reply) => {
    const token = str((req.params as Record<string, string>).token);
    const info = await svc.inviteInfo(token);
    if (!info) return page(reply, v.messagePage('Invitación no válida', 'La invitación ha caducado, se ha anulado o ya se usó. Pide una nueva a quien te invitó.'), 410);
    return page(reply, v.invitePage(info, req.csrfToken, token, req.session));
  });
  app.post('/invitacion/:token', authLimit, async (req, reply) => {
    const token = str((req.params as Record<string, string>).token), b = body(req);
    try {
      const r = await svc.acceptInvite(token, {viewer: req.session ? {userId: req.session.userId, email: req.session.email} : null, name: str(b.name), password: str(b.password), terms: b.terms === '1'});
      const ws = (await tx({userId: r.userId}, db => db.query("SELECT workspace_id FROM memberships WHERE user_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 1", [r.userId]))).rows[0]?.workspace_id;
      if (req.cookies[SID]) await svc.logout(req.cookies[SID]!);
      setSid(reply, await svc.startSession(r.userId, ws));
      return reply.redirect('/app');
    } catch (e) {
      if (e instanceof AppError && [400, 401, 409].includes(e.status)) {
        const info = await svc.inviteInfo(token);
        if (info) return page(reply, v.invitePage(info, req.csrfToken, token, req.session, e.message), e.status);
      }
      throw e;
    }
  });

  // ---- aplicación ----
  app.get('/app', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    const data = await tx(s, async db => ({
      students: staff(s.role) ? (await db.query('SELECT count(*)::int n FROM students WHERE workspace_id=$1 AND archived_at IS NULL', [s.workspaceId])).rows[0].n : 0,
      members: staff(s.role) ? (await db.query("SELECT count(*)::int n FROM memberships WHERE workspace_id=$1 AND status='active'", [s.workspaceId])).rows[0].n : 0,
      invitations: staff(s.role) ? (await db.query('SELECT count(*)::int n FROM invitations WHERE workspace_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()', [s.workspaceId])).rows[0].n : 0,
      recent: staff(s.role) ? (await db.query('SELECT id,full_name,level,archived_at FROM students WHERE workspace_id=$1 AND archived_at IS NULL ORDER BY created_at DESC LIMIT 5', [s.workspaceId])).rows : [],
      studentName: s.studentId ? (await db.query('SELECT full_name FROM students WHERE id=$1 AND workspace_id=$2', [s.studentId, s.workspaceId])).rows[0]?.full_name : null,
    }));
    return page(reply, v.home(s, data));
  });

  app.get('/app/alumnos', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    const q = str((req.query as Record<string, string>).q).slice(0, 60);
    const view = (req.query as Record<string, string>).vista === 'lista' ? 'lista' : 'tarjetas';
    return page(reply, v.students(s, await svc.listStudents(s, q), q, undefined, view));
  });
  app.get('/app/alumnos/nuevo', async (req, reply) => { const s = need(req, reply); if (!s) return; if (!canManageStudents(s)) throw new AppError(403, 'No tienes permiso para hacer esto.'); return page(reply, v.studentForm(s, req.csrfToken)); });
  app.post('/app/alumnos', async (req, reply) => {
    const s = need(req, reply); if (!s) return; const b = body(req);
    try { const id = await svc.createStudent(s, str(b.fullName), str(b.level)); return reply.redirect(`/app/alumnos/${id}?ok=creado`); }
    catch (e) { if (e instanceof AppError && e.status === 400) return page(reply, v.studentForm(s, req.csrfToken, undefined, e.message), 400); throw e; }
  });
  app.get('/app/alumnos/:id', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    const q = req.query as Record<string, string>;
    const st = await svc.getStudent(s, str((req.params as Record<string, string>).id));
    const access = staff(s.role) ? await filterAccess(s, st.id) : [];
    return page(reply, v.studentDetail(s, st, req.csrfToken, access, q.ok === 'creado' ? 'Alumno creado. Ahora puedes invitar a su familia si quieres.' : q.ok === 'invitado' ? 'Invitación enviada.' : q.ok === 'baja' ? 'Acceso dado de baja.' : undefined, q.err ? 'No se ha podido completar la acción.' : undefined));
  });
  async function filterAccess(s: svc.Session, studentId: string) {
    return tx(s, async db => (await db.query(
      "SELECT m.id,m.user_id,u.name,u.email,m.role,s.full_name AS student_name FROM memberships m JOIN users u ON u.id=m.user_id JOIN students s ON s.id=m.student_id AND s.workspace_id=m.workspace_id WHERE m.workspace_id=$1 AND m.student_id=$2 AND m.status='active' ORDER BY m.role", [s.workspaceId, studentId])).rows as svc.Member[]);
  }
  app.get('/app/alumnos/:id/editar', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    if (!staff(s.role)) throw new AppError(403, 'No tienes permiso para hacer esto.');
    return page(reply, v.studentForm(s, req.csrfToken, await svc.getStudent(s, str((req.params as Record<string, string>).id))));
  });
  app.post('/app/alumnos/:id/editar', async (req, reply) => {
    const s = need(req, reply); if (!s) return; const id = str((req.params as Record<string, string>).id), b = body(req);
    if (!sec.isUuid(id)) throw new AppError(404, 'No encontrado.');
    try { await svc.updateStudent(s, id, str(b.fullName), str(b.level)); return reply.redirect(`/app/alumnos/${id}`); }
    catch (e) { if (e instanceof AppError && e.status === 400) return page(reply, v.studentForm(s, req.csrfToken, {id, full_name: str(b.fullName), level: str(b.level), archived_at: null}, e.message), 400); throw e; }
  });

  app.get('/app/personas', async (req, reply) => {
    const s = need(req, reply); if (!s) return; const q = req.query as Record<string, string>;
    const [m, i] = await Promise.all([svc.listMembers(s), svc.listInvitations(s)]);
    return page(reply, v.people(s, req.csrfToken, m, i, q.ok === 'invitado' ? 'Invitación enviada.' : q.ok === 'anulada' ? 'Invitación anulada.' : q.ok === 'baja' ? 'Acceso dado de baja.' : undefined));
  });
  app.post('/app/invitaciones', authLimit, async (req, reply) => {
    const s = need(req, reply); if (!s) return; const b = body(req);
    const back = sec.isUuid(b.studentId) ? `/app/alumnos/${b.studentId}` : '/app/personas';
    try { await svc.invite(s, str(b.email), str(b.role), b.studentId); return reply.redirect(`${back}?ok=invitado`); }
    catch (e) {
      if (e instanceof AppError && [400, 409].includes(e.status)) {
        if (back === '/app/personas') return page(reply, v.people(s, req.csrfToken, await svc.listMembers(s), await svc.listInvitations(s), undefined, e.message), e.status);
        return page(reply, v.studentDetail(s, await svc.getStudent(s, b.studentId!), req.csrfToken, await filterAccess(s, b.studentId!), undefined, e.message), e.status);
      }
      throw e;
    }
  });
  app.post('/app/invitaciones/:id/anular', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    await svc.revokeInvitation(s, str((req.params as Record<string, string>).id));
    return reply.redirect('/app/personas?ok=anulada');
  });
  app.post('/app/personas/:id/baja', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    await svc.revokeMember(s, str((req.params as Record<string, string>).id));
    return reply.redirect(str(req.headers.referer).includes('/app/alumnos/') ? new URL(req.headers.referer!).pathname + '?ok=baja' : '/app/personas?ok=baja');
  });

  app.get('/app/cuenta', async (req, reply) => {
    const s = need(req, reply); if (!s) return; const q = req.query as Record<string, string>;
    return page(reply, v.account(s, req.csrfToken, q.ok ? 'Cambios guardados.' : undefined));
  });
  app.post('/app/cuenta', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    try { await svc.updateProfile(s, str(body(req).name)); return reply.redirect('/app/cuenta?ok=1'); }
    catch (e) { if (e instanceof AppError && e.status === 400) return page(reply, v.account(s, req.csrfToken, undefined, e.message), 400); throw e; }
  });
  app.post('/app/cuenta/contrasena', authLimit, async (req, reply) => {
    const s = need(req, reply); if (!s) return; const b = body(req);
    try { await svc.changePassword(s, str(b.current), str(b.next)); return reply.redirect('/app/cuenta?ok=1'); }
    catch (e) { if (e instanceof AppError && e.status === 400) return page(reply, v.account(s, req.csrfToken, undefined, e.message), 400); throw e; }
  });
  app.post('/app/cuenta/cerrar-todas', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    await svc.logoutEverywhere(s.userId); reply.clearCookie(SID, {path: '/'}); return reply.redirect('/entrar');
  });
  app.post('/app/espacio', async (req, reply) => {
    const s = need(req, reply); if (!s) return;
    await svc.switchWorkspace(s, str(body(req).workspaceId)); return reply.redirect('/app');
  });
  return app;
}
