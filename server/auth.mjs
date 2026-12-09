import {randomBytes,scrypt as scryptCallback,createHash,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {db,inTransaction} from './db.mjs';
const scrypt=promisify(scryptCallback);
export class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
export const ensure=(condition,message,status=400)=>{if(!condition)throw new ApiError(status,message)};
export const isUUID=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
export const email=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const token=()=>randomBytes(32).toString('base64url');
export const digest=value=>createHash('sha256').update(value).digest('hex');
const cookieName=process.env.NODE_ENV==='production'?'__Host-ua-session':'ua-session';
const preCookie=process.env.NODE_ENV==='production'?'__Host-ua-pre':'ua-pre';
const cookieAttrs=()=>'; Path=/; HttpOnly; SameSite=Lax'+(process.env.NODE_ENV==='production'?'; Secure':'');
export function setCookie(res,name,value,maxAge){
 const existing=res.getHeader('Set-Cookie')||[];
 res.setHeader('Set-Cookie',[...(Array.isArray(existing)?existing:[existing]),name+'='+value+'; Max-Age='+maxAge+cookieAttrs()]);
}
function cookies(req){
 return Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim().split('=')).filter(([a,b])=>Boolean(a&&b)));
}
function safeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 const aa=Buffer.from(a),bb=Buffer.from(b);
 return aa.length===bb.length&&timingSafeEqual(aa,bb);
}
export function checkOrigin(req){
 const origin=req.headers.origin;
 const allowed=process.env.APP_ORIGIN;
 if(origin&&allowed&&origin!==allowed)throw new ApiError(403,'Origen de solicitud no permitido.');
 if(req.headers['sec-fetch-site']==='cross-site')throw new ApiError(403,'Solicitud de otro sitio bloqueada.');
}
export function loginCsrf(req,res){
 const value=token();setCookie(res,preCookie,value,1800);
 return {csrfToken:value};
}
export function checkPreCsrf(req){
 ensure(safeEqual(cookies(req)[preCookie],req.headers['x-csrf-token']), 'Formulario caducado o no autorizado.',403);
}
export async function makePassword(password){
 ensure(typeof password==='string'&&password.length>=12&&password.length<=128,'Contraseña de entre 12 y 128 caracteres.');
 const salt=randomBytes(16).toString('hex'),hash=await scrypt(password,salt,64);
 return 'scrypt$'+salt+'$'+hash.toString('hex');
}
async function verifyPassword(password,encoded){
 const [kind,salt,hash]=String(encoded).split('$');
 if(kind!=='scrypt'||!salt||!hash||!/^[a-f0-9]{128}$/.test(hash))return false;
 const bytes=await scrypt(String(password),salt,64);
 return timingSafeEqual(bytes,Buffer.from(hash,'hex'));
}
export async function signIn(req,res,input){
 checkPreCsrf(req);
 const mail=String(input.email||'').trim().toLowerCase();
 ensure(email(mail)&&typeof input.password==='string','Comprueba el correo y la contraseña.');
 const row=(await db().query('SELECT id,password_hash FROM users WHERE email=$1',[mail])).rows[0];
 const dummy='scrypt$6d2fb0bf25064e7c96a0d4f5730fd11f$'+'0'.repeat(128);
 const valid=await verifyPassword(input.password,row?.password_hash||dummy);
 ensure(row&&valid,'Credenciales incorrectas.',401);
 const login=token(),csrf=token();
 await db().query("INSERT INTO sessions(token_hash,user_id,csrf_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[digest(login),row.id,digest(csrf)]);
 setCookie(res,cookieName,login,7*86400);setCookie(res,preCookie,'',0);
 return {ok:true,csrfToken:csrf};
}
export async function requireUser(req){
 const value=cookies(req)[cookieName];
 ensure(value&&value.length>20,'Accede a tu cuenta.',401);
 const query='SELECT u.id AS account_id,u.name,u.email,m.workspace_id,m.role,m.student_id,w.name AS workspace_name,w.kind AS workspace_kind,s.csrf_hash FROM sessions s JOIN users u ON u.id=s.user_id JOIN memberships m ON m.user_id=u.id JOIN workspaces w ON w.id=m.workspace_id WHERE s.token_hash=$1 AND s.expires_at>now()';
 const row=(await db().query(query,[digest(value)])).rows[0];
 ensure(row,'Tu sesión ha caducado.',401);
 return {...row,userId:['student','family'].includes(row.role)?row.student_id:row.account_id};
}
export function requireCsrf(req,user){
 ensure(safeEqual(digest(String(req.headers['x-csrf-token']||'')),user.csrf_hash),'Formulario no autorizado.',403);
}
export async function signOut(req,res){
 const value=cookies(req)[cookieName];
 if(value)await db().query('DELETE FROM sessions WHERE token_hash=$1',[digest(value)]);
 setCookie(res,cookieName,'',0);
 return {ok:true};
}
export async function issueInvitation(actor,input){
 ensure(actor.role==='academy-admin'||actor.role==='private-teacher'&&['student','family'].includes(input.role),'Solo responsables del espacio pueden invitar.',403);
 ensure(['academy-teacher','student','family'].includes(input.role),'Rol de invitación incorrecto.');
 let studentId=null;
 if(['student','family'].includes(input.role)){
  ensure(isUUID(input.studentId),'Selecciona una ficha de alumno.');
  const row=(await db().query("SELECT id FROM records WHERE id=$1 AND workspace_id=$2 AND kind='student'",[input.studentId,actor.workspace_id])).rows[0];
  ensure(row,'Alumno inexistente en esta academia.',404);studentId=row.id;
 }
 const code=token();
 await db().query("INSERT INTO invites(token_hash,workspace_id,role,student_id,expires_at,created_by) VALUES($1,$2,$3,$4,now()+interval '72 hours',$5)",[digest(code),actor.workspace_id,input.role,studentId,actor.account_id]);
 const origin=process.env.APP_ORIGIN||'http://127.0.0.1:4173';
 return {url:origin+'/activar?code='+encodeURIComponent(code),expiresInHours:72};
}
export async function inviteInfo(code){
 ensure(typeof code==='string'&&code.length>=30,'Invitación incorrecta.');
 const r=(await db().query("SELECT i.role,w.name AS workspace_name FROM invites i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token_hash=$1 AND i.used_at IS NULL AND i.expires_at>now()",[digest(code)])).rows[0];
 ensure(r,'Invitación caducada o ya utilizada.',404);
 return {role:r.role,workspaceName:r.workspace_name};
}
export async function activateInvitation(req,input){
 checkPreCsrf(req);
 const code=String(input.code||''),mail=String(input.email||'').trim().toLowerCase();
 ensure(code.length>=30&&email(mail),'Revisa la invitación y el correo.');
 const name=String(input.name||'').trim();
 ensure(name.length>=2&&name.length<=120,'Nombre incorrecto.');
 const password=await makePassword(input.password);
 return inTransaction(async client=>{
  const invite=(await client.query("SELECT * FROM invites WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE",[digest(code)])).rows[0];
  ensure(invite,'La invitación ha caducado.',404);
  const existing=(await client.query('SELECT id FROM users WHERE email=$1',[mail])).rows[0];
  ensure(!existing,'Ese correo ya tiene una cuenta. Solicita otra invitación.',409);
  const created=(await client.query('INSERT INTO users(email,name,password_hash) VALUES($1,$2,$3) RETURNING id',[mail,name,password])).rows[0];
  await client.query('INSERT INTO memberships(user_id,workspace_id,role,student_id) VALUES($1,$2,$3,$4)',[created.id,invite.workspace_id,invite.role,invite.student_id]);
  await client.query('UPDATE invites SET used_at=now() WHERE token_hash=$1',[digest(code)]);
  return {ok:true};
 });
}
export async function bootstrap({mail,password,name,workspaceName,kind}){
 ensure(email(mail)&&name?.length>=2&&workspaceName?.length>=2&&['profesor','academia'].includes(kind),'Configuración de alta inválida.');
 const hashed=await makePassword(password);
 return inTransaction(async client=>{
  ensure(!(await client.query('SELECT id FROM users WHERE email=$1',[mail])).rowCount,'El correo ya está registrado.',409);
  const w=(await client.query('INSERT INTO workspaces(name,kind) VALUES($1,$2) RETURNING id',[workspaceName,kind])).rows[0];
  const u=(await client.query('INSERT INTO users(email,name,password_hash) VALUES($1,$2,$3) RETURNING id',[mail,name,hashed])).rows[0];
  await client.query('INSERT INTO memberships(user_id,workspace_id,role) VALUES($1,$2,$3)',[u.id,w.id,kind==='profesor'?'private-teacher':'academy-admin']);
  return {workspaceId:w.id};
 });
}
