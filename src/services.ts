import {randomUUID} from 'node:crypto';
import {tx, audit, pool, type Db} from './db.ts';
import {config} from './config.ts';
import {queueMail} from './mail.ts';
import * as sec from './security.ts';
import {canInvite, canRevoke, canManageStudents, canViewStudent, canListStudents, canSeeMembers, type Actor, type Role, ROLE_LABEL} from './policy.ts';

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const forbid = (msg = 'No tienes permiso para hacer esto.') => new AppError(403, msg);
const notFound = () => new AppError(404, 'No encontrado.');
const ms = {h: 3600e3, m: 60e3, d: 86400e3};

// ---------- Registro y verificación ----------
export interface SignupInput { name: string; email: string; password: string; kind: 'private' | 'academy'; workspaceName: string; terms: boolean }
export async function signup(i: SignupInput): Promise<void> {
  const email = sec.normEmail(i.email), name = sec.cleanText(i.name, 120), wsName = sec.cleanText(i.workspaceName, 120);
  if (!sec.validEmail(email)) throw new AppError(400, 'Introduce un correo válido.');
  if (name.length < 2) throw new AppError(400, 'Escribe tu nombre.');
  if (wsName.length < 2) throw new AppError(400, i.kind === 'academy' ? 'Escribe el nombre de la academia.' : 'Escribe el nombre de tu espacio.');
  if (!['private', 'academy'].includes(i.kind)) throw new AppError(400, 'Elige cómo vas a trabajar.');
  if (!i.terms) throw new AppError(400, 'Debes aceptar la política de privacidad y las condiciones.');
  const pwErr = sec.passwordProblem(i.password, email);
  if (pwErr) throw new AppError(400, pwErr);
  const passwordHash = await sec.hashPassword(i.password);
  await tx({}, async db => {
    const exists = await db.query('SELECT 1 FROM users WHERE email=$1', [email]);
    if (exists.rowCount) {
      // Respuesta idéntica para no revelar qué correos existen; el titular recibe un aviso.
      await queueMail(db, email, 'Ya tienes una cuenta en Unespacio Aula',
        `Alguien ha intentado crear una cuenta con este correo, pero ya existe una.\n\nPuedes entrar aquí: ${config.publicUrl}/entrar\nSi olvidaste la contraseña: ${config.publicUrl}/recuperar\n\nSi no has sido tú, ignora este mensaje.`);
      return;
    }
    const userId = randomUUID(), wsId = randomUUID();
    await db.query("SELECT set_config('app.user_id',$1,true), set_config('app.workspace_id',$2,true)", [userId, wsId]);
    await db.query('INSERT INTO users(id,email,name,password_hash,terms_accepted_at) VALUES($1,$2,$3,$4,now())', [userId, email, name, passwordHash]);
    await db.query('INSERT INTO workspaces(id,name,kind) VALUES($1,$2,$3)', [wsId, wsName, i.kind]);
    await db.query('INSERT INTO memberships(workspace_id,workspace_kind,user_id,role) VALUES($1,$2,$3,$4)',
      [wsId, i.kind, userId, i.kind === 'private' ? 'private_teacher' : 'academy_admin']);
    await audit(db, wsId, userId, 'workspace.created', 'workspace', wsId);
    await sendVerification(db, userId, email);
  });
}

async function sendVerification(db: Db, userId: string, email: string) {
  const token = sec.newToken();
  await db.query("DELETE FROM auth_tokens WHERE user_id=$1 AND purpose='verify_email'", [userId]);
  await db.query("INSERT INTO auth_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'verify_email',$3)",
    [sec.sha256(token), userId, new Date(Date.now() + config.verifyHours * ms.h)]);
  await queueMail(db, email, 'Confirma tu correo en Unespacio Aula',
    `Hola:\n\nConfirma tu correo para empezar a usar Unespacio Aula:\n${config.publicUrl}/verificar?token=${token}\n\nEl enlace caduca en ${config.verifyHours} horas. Si no has creado una cuenta, ignora este mensaje.`);
}

export async function resendVerification(emailRaw: string) {
  const email = sec.normEmail(emailRaw);
  await tx({}, async db => {
    const u = (await db.query('SELECT id FROM users WHERE email=$1 AND email_verified_at IS NULL', [email])).rows[0];
    if (u) await sendVerification(db, u.id, email);
  });
}

export async function verifyEmail(token: string): Promise<boolean> {
  return tx({}, async db => {
    const r = await db.query(
      "UPDATE auth_tokens SET used_at=now() WHERE token_hash=$1 AND purpose='verify_email' AND used_at IS NULL AND expires_at>now() RETURNING user_id",
      [sec.sha256(token)]);
    if (!r.rowCount) return false;
    await db.query('UPDATE users SET email_verified_at=coalesce(email_verified_at,now()) WHERE id=$1', [r.rows[0].user_id]);
    return true;
  });
}

// ---------- Contraseñas ----------
export async function requestReset(emailRaw: string) {
  const email = sec.normEmail(emailRaw);
  if (!sec.validEmail(email)) return;
  await tx({}, async db => {
    const u = (await db.query('SELECT id FROM users WHERE email=$1', [email])).rows[0];
    if (!u) return;
    const token = sec.newToken();
    await db.query("DELETE FROM auth_tokens WHERE user_id=$1 AND purpose='reset_password'", [u.id]);
    await db.query("INSERT INTO auth_tokens(token_hash,user_id,purpose,expires_at) VALUES($1,$2,'reset_password',$3)",
      [sec.sha256(token), u.id, new Date(Date.now() + config.resetMinutes * ms.m)]);
    await queueMail(db, email, 'Restablece tu contraseña de Unespacio Aula',
      `Has pedido restablecer tu contraseña:\n${config.publicUrl}/restablecer?token=${token}\n\nEl enlace sirve una sola vez y caduca en ${config.resetMinutes} minutos. Si no has sido tú, ignora este mensaje: tu contraseña no cambia.`);
  });
}

export async function resetTokenValid(token: string) {
  const r = await pool.query("SELECT 1 FROM auth_tokens WHERE token_hash=$1 AND purpose='reset_password' AND used_at IS NULL AND expires_at>now()", [sec.sha256(token)]);
  return !!r.rowCount;
}

export async function resetPassword(token: string, password: string) {
  await tx({}, async db => {
    const t = (await db.query(
      "SELECT t.user_id,u.email FROM auth_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=$1 AND t.purpose='reset_password' AND t.used_at IS NULL AND t.expires_at>now() FOR UPDATE OF t",
      [sec.sha256(token)])).rows[0];
    if (!t) throw new AppError(400, 'El enlace no es válido o ha caducado. Pide uno nuevo.');
    const pwErr = sec.passwordProblem(password, t.email);
    if (pwErr) throw new AppError(400, pwErr);
    await db.query('UPDATE auth_tokens SET used_at=now() WHERE token_hash=$1', [sec.sha256(token)]);
    await db.query('UPDATE users SET password_hash=$2,failed_logins=0,locked_until=NULL,email_verified_at=coalesce(email_verified_at,now()) WHERE id=$1', [t.user_id, await sec.hashPassword(password)]);
    await db.query('DELETE FROM sessions WHERE user_id=$1', [t.user_id]); // cierra todas las sesiones
    await audit(db, null, t.user_id, 'password.reset');
  });
}

export async function changePassword(a: Actor & {csrf: string}, current: string, next: string) {
  await tx({userId: a.userId}, async db => {
    const u = (await db.query('SELECT email,password_hash FROM users WHERE id=$1', [a.userId])).rows[0];
    if (!u || !(await sec.verifyPassword(u.password_hash, current))) throw new AppError(400, 'La contraseña actual no es correcta.');
    const pwErr = sec.passwordProblem(next, u.email);
    if (pwErr) throw new AppError(400, pwErr);
    await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [a.userId, await sec.hashPassword(next)]);
    await db.query('DELETE FROM sessions WHERE user_id=$1 AND csrf_token<>$2', [a.userId, a.csrf]); // mantiene solo la actual
    await audit(db, null, a.userId, 'password.changed');
  });
}

export async function updateProfile(a: Actor, nameRaw: string) {
  const name = sec.cleanText(nameRaw, 120);
  if (name.length < 2) throw new AppError(400, 'Escribe tu nombre.');
  await tx({userId: a.userId}, db => db.query('UPDATE users SET name=$2 WHERE id=$1', [a.userId, name]));
}

// ---------- Sesiones ----------
export interface Session extends Actor { noSpace?: boolean; csrf: string; name: string; email: string; workspaceName: string; spaces: {id: string; name: string; role: Role}[] }

export type LoginResult = {ok: true; token: string} | {ok: false; reason: 'invalid' | 'unverified'};
export async function login(emailRaw: string, password: string): Promise<LoginResult> {
  const email = sec.normEmail(emailRaw);
  return tx({}, async db => {
    const u = (await db.query('SELECT id,password_hash,email_verified_at,failed_logins,locked_until FROM users WHERE email=$1 FOR UPDATE', [email])).rows[0];
    const locked = u?.locked_until && new Date(u.locked_until) > new Date();
    const good = await sec.verifyPassword(u?.password_hash ?? sec.DUMMY_HASH, password);
    if (!u || locked || !good) {
      if (u && !locked) {
        const n = u.failed_logins + 1;
        await db.query('UPDATE users SET failed_logins=$2,locked_until=$3 WHERE id=$1',
          [u.id, n >= config.maxLoginFailures ? 0 : n, n >= config.maxLoginFailures ? new Date(Date.now() + config.lockMinutes * ms.m) : null]);
      }
      return {ok: false as const, reason: 'invalid' as const};
    }
    if (!u.email_verified_at) return {ok: false as const, reason: 'unverified' as const};
    await db.query('UPDATE users SET failed_logins=0,locked_until=NULL WHERE id=$1', [u.id]);
    return {ok: true as const, token: await createSession(db, u.id)};
  });
}

export async function createSession(db: Db, userId: string): Promise<string> {
  await db.query('DELETE FROM sessions WHERE user_id=$1 AND expires_at<now()', [userId]);
  const token = sec.newToken();
  await db.query("SELECT set_config('app.user_id',$1,true)", [userId]);
  const ws = (await db.query("SELECT workspace_id FROM memberships WHERE user_id=$1 AND status='active' ORDER BY created_at LIMIT 1", [userId])).rows[0]?.workspace_id ?? null;
  await db.query('INSERT INTO sessions(token_hash,user_id,workspace_id,csrf_token,expires_at) VALUES($1,$2,$3,$4,$5)',
    [sec.sha256(token), userId, ws, sec.newToken(), new Date(Date.now() + config.sessionDays * ms.d)]);
  return token;
}

export async function getSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  const s = (await pool.query(
    'SELECT s.user_id,s.workspace_id,s.csrf_token,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.email_verified_at IS NOT NULL',
    [sec.sha256(token)])).rows[0];
  if (!s) return null;
  return tx({userId: s.user_id}, async db => {
    const spaces = (await db.query(
      "SELECT m.workspace_id AS id,w.name,m.role,m.workspace_kind,m.student_id FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.user_id=$1 AND m.status='active' ORDER BY m.created_at", [s.user_id])).rows;
    const cur = spaces.find(x => x.id === s.workspace_id);
    if (!cur) return {userId: s.user_id, workspaceId: '', kind: 'private' as const, role: 'student' as Role, studentId: null, csrf: s.csrf_token, name: s.name, email: s.email, workspaceName: '', spaces: [], noSpace: true} as Session;
    return {userId: s.user_id, workspaceId: cur.id, kind: cur.workspace_kind, role: cur.role, studentId: cur.student_id, csrf: s.csrf_token, name: s.name, email: s.email,
      workspaceName: cur.name, spaces: spaces.map(x => ({id: x.id, name: x.name, role: x.role}))};
  });
}

export const logout = (token: string) => pool.query('DELETE FROM sessions WHERE token_hash=$1', [sec.sha256(token)]);
export const logoutEverywhere = (userId: string) => pool.query('DELETE FROM sessions WHERE user_id=$1', [userId]);

export async function switchWorkspace(a: Actor & {csrf: string}, wsId: string) {
  if (!sec.isUuid(wsId)) throw notFound();
  await tx({userId: a.userId}, async db => {
    const m = await db.query("SELECT 1 FROM memberships WHERE user_id=$1 AND workspace_id=$2 AND status='active'", [a.userId, wsId]);
    if (!m.rowCount) throw notFound();
    await db.query('UPDATE sessions SET workspace_id=$1 WHERE csrf_token=$2 AND user_id=$3', [wsId, a.csrf, a.userId]);
  });
}

// ---------- Alumnos ----------
export interface Student { id: string; full_name: string; level: string | null; archived_at: string | null }
export async function createStudent(a: Actor, fullName: string, level: string) {
  if (!canManageStudents(a)) throw forbid();
  const n = sec.cleanText(fullName, 120), l = sec.cleanText(level, 60);
  if (n.length < 2) throw new AppError(400, 'Escribe el nombre del alumno.');
  return tx(a, async db => {
    const r = await db.query('INSERT INTO students(workspace_id,full_name,level) VALUES($1,$2,$3) RETURNING id', [a.workspaceId, n, l || null]);
    await audit(db, a.workspaceId, a.userId, 'student.created', 'student', r.rows[0].id);
    return r.rows[0].id as string;
  });
}
export async function listStudents(a: Actor, q = ''): Promise<Student[]> {
  if (!canListStudents(a)) throw forbid();
  return tx(a, async db => (await db.query(
    "SELECT id,full_name,level,archived_at FROM students WHERE workspace_id=$1 AND archived_at IS NULL AND ($2='' OR full_name ILIKE '%'||$2||'%') ORDER BY full_name LIMIT 500",
    [a.workspaceId, q.replace(/[%_\\]/g, '\\$&').slice(0, 60)])).rows);
}
export async function getStudent(a: Actor, id: string): Promise<Student> {
  if (!sec.isUuid(id) || !canViewStudent(a, id)) throw notFound(); // mismo error para "no existe" y "no autorizado"
  const s = (await tx(a, db => db.query('SELECT id,full_name,level,archived_at FROM students WHERE id=$1 AND workspace_id=$2', [id, a.workspaceId]))).rows[0];
  if (!s) throw notFound();
  return s;
}
export async function updateStudent(a: Actor, id: string, fullName: string, level: string) {
  if (!canManageStudents(a)) throw forbid();
  const n = sec.cleanText(fullName, 120), l = sec.cleanText(level, 60);
  if (n.length < 2) throw new AppError(400, 'Escribe el nombre del alumno.');
  const r = await tx(a, db => db.query('UPDATE students SET full_name=$3,level=$4 WHERE id=$1 AND workspace_id=$2', [id, a.workspaceId, n, l || null]));
  if (!r.rowCount) throw notFound();
}

// ---------- Personas e invitaciones ----------
export interface Member { id: string; user_id: string; name: string; email: string; role: Role; student_name: string | null }
export interface Invitation { id: string; email: string; role: Role; student_name: string | null; expires_at: string; accepted_at: string | null; revoked_at: string | null }

export async function listMembers(a: Actor): Promise<Member[]> {
  if (!canSeeMembers(a)) throw forbid();
  return tx(a, async db => (await db.query(
    `SELECT m.id,m.user_id,u.name,u.email,m.role,s.full_name AS student_name FROM memberships m
       JOIN users u ON u.id=m.user_id LEFT JOIN students s ON s.id=m.student_id AND s.workspace_id=m.workspace_id
      WHERE m.workspace_id=$1 AND m.status='active' ORDER BY m.role,u.name`, [a.workspaceId])).rows);
}
export async function listInvitations(a: Actor): Promise<Invitation[]> {
  if (!canSeeMembers(a)) throw forbid();
  return tx(a, async db => (await db.query(
    `SELECT i.id,i.email,i.role,s.full_name AS student_name,i.expires_at,i.accepted_at,i.revoked_at FROM invitations i
       LEFT JOIN students s ON s.id=i.student_id AND s.workspace_id=i.workspace_id
      WHERE i.workspace_id=$1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC`, [a.workspaceId])).rows);
}

export async function invite(a: Actor, emailRaw: string, role: string, studentId?: string) {
  const email = sec.normEmail(emailRaw);
  if (!sec.validEmail(email)) throw new AppError(400, 'Introduce un correo válido.');
  if (!['academy_teacher', 'student', 'family'].includes(role) || !canInvite(a, role as Role)) throw forbid('No puedes invitar a ese tipo de persona.');
  const needsStudent = role === 'student' || role === 'family';
  if (needsStudent && !sec.isUuid(studentId)) throw new AppError(400, 'Elige el alumno al que pertenece este acceso.');
  const token = sec.newToken();
  return tx(a, async db => {
    if (needsStudent) {
      const s = await db.query('SELECT 1 FROM students WHERE id=$1 AND workspace_id=$2 AND archived_at IS NULL', [studentId, a.workspaceId]);
      if (!s.rowCount) throw notFound();
      const taken = await db.query("SELECT 1 FROM memberships WHERE student_id=$1 AND role=$2 AND status='active'", [studentId, role]);
      if (taken.rowCount) throw new AppError(409, role === 'family' ? 'Este alumno ya tiene un familiar con acceso.' : 'Este alumno ya tiene su acceso.');
    }
    const already = await db.query("SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 AND m.status='active' AND u.email=$2", [a.workspaceId, email]);
    if (already.rowCount) throw new AppError(409, 'Esa persona ya tiene acceso a este espacio.');
    await db.query("UPDATE invitations SET revoked_at=now() WHERE workspace_id=$1 AND email=$2 AND accepted_at IS NULL AND revoked_at IS NULL", [a.workspaceId, email]);
    const r = await db.query(
      'INSERT INTO invitations(workspace_id,workspace_kind,email,role,student_id,token_hash,expires_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [a.workspaceId, a.kind, email, role, needsStudent ? studentId : null, sec.sha256(token), new Date(Date.now() + config.inviteDays * ms.d), a.userId]);
    const ws = (await db.query('SELECT name FROM workspaces WHERE id=$1', [a.workspaceId])).rows[0].name;
    await queueMail(db, email, `Te han invitado a ${ws} en Unespacio Aula`,
      `Hola:\n\n${ws} te invita a Unespacio Aula como ${ROLE_LABEL[role as Role].toLowerCase()}.\n\nAcepta la invitación aquí:\n${config.publicUrl}/invitacion/${token}\n\nLa invitación caduca en ${config.inviteDays} días y solo sirve para este correo. Si no la esperabas, ignórala.`);
    await audit(db, a.workspaceId, a.userId, 'invitation.created', 'invitation', r.rows[0].id);
    return r.rows[0].id as string;
  });
}

export async function revokeInvitation(a: Actor, id: string) {
  if (!canSeeMembers(a) || !sec.isUuid(id)) throw notFound();
  const r = await tx(a, async db => {
    const x = await db.query("UPDATE invitations SET revoked_at=now() WHERE id=$1 AND workspace_id=$2 AND accepted_at IS NULL AND revoked_at IS NULL AND role=ANY($3) RETURNING id",
      [id, a.workspaceId, ['academy_teacher', 'student', 'family'].filter(r => canInvite(a, r as Role))]);
    if (x.rowCount) await audit(db, a.workspaceId, a.userId, 'invitation.revoked', 'invitation', id);
    return x;
  });
  if (!r.rowCount) throw notFound();
}

export async function revokeMember(a: Actor, membershipId: string) {
  if (!sec.isUuid(membershipId)) throw notFound();
  await tx(a, async db => {
    const m = (await db.query("SELECT user_id,role FROM memberships WHERE id=$1 AND workspace_id=$2 AND status='active' FOR UPDATE", [membershipId, a.workspaceId])).rows[0];
    if (!m) throw notFound();
    if (!canRevoke(a, m.role, m.user_id)) throw forbid('No puedes dar de baja a esta persona.');
    await db.query("UPDATE memberships SET status='revoked',revoked_at=now() WHERE id=$1", [membershipId]);
    await db.query('UPDATE sessions SET workspace_id=NULL WHERE user_id=$1 AND workspace_id=$2', [m.user_id, a.workspaceId]);
    await audit(db, a.workspaceId, a.userId, 'member.revoked', 'membership', membershipId);
  });
}

export interface InviteInfo { workspaceName: string; role: Role; email: string; studentName: string | null; userExists: boolean }
export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  return tx({inviteHash: sec.sha256(token)}, async db => {
    const i = (await db.query(
      'SELECT workspace_id,role,email,student_id FROM invitations WHERE token_hash=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now()', [sec.sha256(token)])).rows[0];
    if (!i) return null;
    await db.query("SELECT set_config('app.workspace_id',$1,true)", [i.workspace_id]);
    const ws = (await db.query('SELECT name FROM workspaces WHERE id=$1', [i.workspace_id])).rows[0].name;
    const st = i.student_id ? (await db.query('SELECT full_name FROM students WHERE id=$1', [i.student_id])).rows[0]?.full_name : null;
    const ex = await db.query('SELECT 1 FROM users WHERE email=$1', [i.email]);
    return {workspaceName: ws, role: i.role, email: i.email, studentName: st ?? null, userExists: !!ex.rowCount};
  });
}

/** Acepta una invitación. Con sesión iniciada (mismo correo) o creando la cuenta (nombre + contraseña). */
export async function acceptInvite(token: string, opts: {viewer?: {userId: string; email: string} | null; name?: string; password?: string; terms?: boolean}): Promise<{userId: string; created: boolean}> {
  const hash = sec.sha256(token);
  return tx({inviteHash: hash}, async db => {
    const i = (await db.query(
      'SELECT id,workspace_id,workspace_kind,role,email,student_id FROM invitations WHERE token_hash=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() FOR UPDATE', [hash])).rows[0];
    if (!i) throw new AppError(410, 'La invitación no es válida, ha caducado o ya se usó.');
    await db.query("SELECT set_config('app.workspace_id',$1,true)", [i.workspace_id]);
    const existing = (await db.query('SELECT id FROM users WHERE email=$1', [i.email])).rows[0];
    let userId: string, created = false;
    if (existing) {
      if (!opts.viewer || opts.viewer.userId !== existing.id) throw new AppError(401, 'Ya existe una cuenta con ese correo. Inicia sesión con ella y vuelve a abrir la invitación.');
      userId = existing.id;
    } else {
      const name = sec.cleanText(opts.name, 120);
      if (name.length < 2) throw new AppError(400, 'Escribe tu nombre.');
      if (!opts.terms) throw new AppError(400, 'Debes aceptar la política de privacidad y las condiciones.');
      const pwErr = sec.passwordProblem(opts.password ?? '', i.email);
      if (pwErr) throw new AppError(400, pwErr);
      userId = randomUUID();
      // El correo de la invitación llegó a su titular: queda verificado.
      await db.query('INSERT INTO users(id,email,name,password_hash,email_verified_at,terms_accepted_at) VALUES($1,$2,$3,$4,now(),now())', [userId, i.email, name, await sec.hashPassword(opts.password!)]);
      created = true;
    }
    await db.query("SELECT set_config('app.user_id',$1,true)", [userId]);
    await db.query(
      `INSERT INTO memberships(workspace_id,workspace_kind,user_id,role,student_id) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT (workspace_id,user_id) DO UPDATE SET status='active',revoked_at=NULL,role=EXCLUDED.role,student_id=EXCLUDED.student_id
         WHERE memberships.status='revoked'`, [i.workspace_id, i.workspace_kind, userId, i.role, i.student_id]);
    const m = await db.query("SELECT 1 FROM memberships WHERE workspace_id=$1 AND user_id=$2 AND status='active' AND role=$3", [i.workspace_id, userId, i.role]);
    if (!m.rowCount) throw new AppError(409, 'Ya tienes acceso a este espacio.');
    await db.query('UPDATE invitations SET accepted_at=now() WHERE id=$1', [i.id]);
    await audit(db, i.workspace_id, userId, 'invitation.accepted', 'invitation', i.id);
    return {userId, created};
  });
}

export async function startSession(userId: string, workspaceId?: string): Promise<string> {
  return tx({userId}, async db => {
    const t = await createSession(db, userId);
    if (workspaceId) await db.query('UPDATE sessions SET workspace_id=$1 WHERE token_hash=$2', [workspaceId, sec.sha256(t)]);
    return t;
  });
}

export async function cleanup() {
  await pool.query('DELETE FROM sessions WHERE expires_at<now()');
  await pool.query("DELETE FROM auth_tokens WHERE expires_at<now()-interval '7 days'");
}
