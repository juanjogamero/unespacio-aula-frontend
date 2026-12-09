import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import Busboy from 'busboy';
import {db,stopDb} from './db.mjs';
import {ApiError,ensure,isUUID,checkOrigin,loginCsrf,checkPreCsrf,signIn,signOut,requireUser,requireCsrf,issueInvitation,inviteInfo,activateInvitation,digest,token} from './auth.mjs';
import {allRecords,view,mutate,submitStudent,downloadFile} from './records.mjs';
const root=path.resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
const mimeTypes={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const limits=new Map();
function rateLimit(req){
 const ip=req.socket.remoteAddress||'unknown',now=Date.now();
 const item=limits.get(ip)||{count:0,reset:now+15*60000};
 if(item.reset<now){item.count=0;item.reset=now+15*60000}
 item.count++;limits.set(ip,item);
 ensure(item.count<=20,'Demasiados intentos. Prueba más tarde.',429);
}
function baseHeaders(res){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; form-action 'self'");
 res.setHeader('Cache-Control','no-store');
 if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000');
}
const reply=(res,status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value))};
function readBody(req,max=20000){
 return new Promise((resolve,reject)=>{
  const pieces=[];let size=0;
  req.on('data',chunk=>{size+=chunk.length;if(size>max){reject(new ApiError(413,'Formulario demasiado grande.'));req.destroy()}else pieces.push(chunk)});
  req.on('error',reject);req.on('end',()=>{try{const input=JSON.parse(Buffer.concat(pieces).toString('utf8')||'{}');ensure(input&&typeof input==='object'&&!Array.isArray(input),'Formulario incorrecto.');resolve(input)}catch(e){reject(e instanceof ApiError?e:new ApiError(400,'JSON incorrecto.'))}});
 });
}
function sniff(file){
 const b=file.bytes,m=file.mime;
 const name=file.name.toLowerCase();
 let ok=false;
 if(name.endsWith('.pdf'))ok=m==='application/pdf'&&b.subarray(0,5).toString()==='%PDF-';
 if(name.endsWith('.png'))ok=m==='image/png'&&b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
 if(name.endsWith('.jpg')||name.endsWith('.jpeg'))ok=m==='image/jpeg'&&b.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
 if(name.endsWith('.webp'))ok=m==='image/webp'&&b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP';
 if(name.endsWith('.docx'))ok=m==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'&&b.subarray(0,2).toString()==='PK';
 if(name.endsWith('.txt'))ok=(m==='text/plain'||m==='application/octet-stream')&&!b.includes(0);
 ensure(ok,'Archivo no permitido o formato incorrecto.');
}
function readMultipart(req){
 return new Promise((resolve,reject)=>{
  let bb,finished=false;const fields={};let attachment=null,tooLarge=false;
  try{bb=Busboy({headers:req.headers,limits:{fileSize:10*1024*1024,files:1,fields:16,parts:17,fieldSize:10000}})}catch{return reject(new ApiError(400,'Formulario de archivo incorrecto.'))}
  const failure=e=>{if(!finished){finished=true;reject(e instanceof ApiError?e:new ApiError(400,'No se pudo leer el archivo.'))}};
  bb.on('file',(_,stream,info)=>{
   const chunks=[];stream.on('data',c=>chunks.push(c));stream.on('limit',()=>{tooLarge=true});
   stream.on('end',()=>{
    if(tooLarge)return;
    const name=path.basename(String(info.filename||'')).slice(0,180);
    if(!name)return;
    attachment={name,mime:String(info.mimeType||''),bytes:Buffer.concat(chunks)};
   });
  });
  bb.on('field',(name,value)=>{if(!Object.hasOwn(fields,name))fields[name]=value});
  bb.on('error',failure);
  bb.on('filesLimit',()=>failure(new ApiError(413,'Solo se permite un archivo.')));
  bb.on('fieldsLimit',()=>failure(new ApiError(413,'Demasiados campos.')));
  bb.on('finish',()=>{
   if(finished)return;
   finished=true;
   if(tooLarge)return reject(new ApiError(413,'El archivo supera 10 MB.'));
   try{if(attachment)sniff(attachment);resolve({fields,attachment})}catch(e){reject(e)}
  });
  req.pipe(bb);
 });
}
async function freshCsrf(req,user){
 const raw=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith((process.env.NODE_ENV==='production'?'__Host-ua-session':'ua-session')+'='));
 ensure(raw,'Sesión inexistente.',401);
 const login=raw.slice(raw.indexOf('=')+1),csrf=token();
 await db().query('UPDATE sessions SET csrf_hash=$2 WHERE token_hash=$1',[digest(login),digest(csrf)]);
 return csrf;
}
async function serveFile(req,res,pathname){
 let name=pathname==='/'||pathname==='/activar'?'index.html':pathname.replace(/^\/+/,'');
 name=decodeURIComponent(name);
 const full=path.resolve(root,name);
 if(!(full===root||full.startsWith(root+path.sep)))throw new ApiError(404,'Página no encontrada.');
 try{
  const body=await readFile(full);res.statusCode=200;res.setHeader('Content-Type',mimeTypes[path.extname(full)]||'application/octet-stream');res.end(body);
 }catch(e){if(e.code==='ENOENT')throw new ApiError(404,'Página no encontrada.');throw e}
}
export function createApp(){
 return http.createServer(async(req,res)=>{
  baseHeaders(res);
  try{
   const url=new URL(req.url||'/',process.env.APP_ORIGIN||'http://127.0.0.1:4173');
   const pathname=url.pathname,method=req.method||'GET';
   if(method!=='GET'&&method!=='HEAD')checkOrigin(req);
   if(!pathname.startsWith('/api/v1/')){
    ensure(method==='GET','Método no permitido.',405);
    return await serveFile(req,res,pathname);
   }
   const p=pathname.slice('/api/v1'.length);
   if(method==='GET'&&p==='/health')return reply(res,200,{ok:true});
   if(method==='GET'&&p==='/ready'){try{await db().query('SELECT 1 FROM workspaces LIMIT 1');return reply(res,200,{ok:true});}catch{return reply(res,503,{ok:false});}}
   if(method==='GET'&&p==='/auth/csrf')return reply(res,200,loginCsrf(req,res));
   if(method==='POST'&&p==='/auth/login'){rateLimit(req);return reply(res,200,await signIn(req,res,await readBody(req)))}
   if(method==='GET'&&p==='/invites/info')return reply(res,200,await inviteInfo(url.searchParams.get('code')));
   if(method==='POST'&&p==='/invites/activate'){rateLimit(req);checkPreCsrf(req);return reply(res,201,await activateInvitation(req,await readBody(req)))}
   const user=await requireUser(req);
   if(method!=='GET')requireCsrf(req,user);
   if(method==='POST'&&p==='/auth/logout')return reply(res,200,await signOut(req,res));
   if(method==='GET'&&p==='/me/snapshot'){
    const state=await allRecords(user),csrf=await freshCsrf(req,user);
    const teachers=user.role==='academy-admin'?(await db().query("SELECT m.user_id AS id,u.name FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 AND m.role='academy-teacher' ORDER BY u.name",[user.workspace_id])).rows:[];
    return reply(res,200,{...view(user,state,csrf),teachers});
   }
   if(method==='POST'&&p==='/admin/invites')return reply(res,201,await issueInvitation(user,await readBody(req)));
   if(method==='POST'&&p==='/reports')return reply(res,201,await mutate(user,'report-publish',await readBody(req)));
   if(method==='POST'&&p==='/fees')return reply(res,200,await mutate(user,'fee-set',await readBody(req)));
   if(method==='POST'&&p==='/resources/share')return reply(res,201,await mutate(user,'resource-share',await readBody(req)));
   if(method==='POST'&&p==='/study-blocks')return reply(res,201,await mutate(user,'study-block',await readBody(req)));
   if(method==='POST'&&p==='/students')return reply(res,201,await mutate(user,'student-create',await readBody(req)));
   if(method==='POST'&&p==='/groups')return reply(res,201,await mutate(user,'group-create',await readBody(req)));
   if(method==='POST'&&p==='/topics')return reply(res,201,await mutate(user,'topic-create',await readBody(req)));
   if(method==='POST'&&p==='/assignments')return reply(res,201,await mutate(user,'assignment-create',await readBody(req)));
   if(method==='POST'&&p==='/lessons')return reply(res,201,await mutate(user,'lesson-create',await readBody(req)));
   if(method==='POST'&&p==='/notices')return reply(res,201,await mutate(user,'notice-create',await readBody(req)));
   if(method==='POST'&&p==='/materials'){
    const {fields,attachment}=await readMultipart(req);
    return reply(res,201,await mutate(user,'material-create',fields,null,attachment));
   }
   const parts=p.split('/').filter(Boolean),kind=parts[0],id=parts[1];
   if(parts.length===2&&method==='PATCH'&&kind==='groups'&&isUUID(id))return reply(res,200,await mutate(user,'group-update',await readBody(req),id));
   if(parts.length===2&&method==='PATCH'&&kind==='students'&&isUUID(id))return reply(res,200,await mutate(user,'student-update',await readBody(req),id));
   if(parts.length===2&&method==='PATCH'&&kind==='topics'&&isUUID(id))return reply(res,200,await mutate(user,'topic-update',await readBody(req),id));
   if(parts.length===2&&method==='PATCH'&&kind==='lessons'&&isUUID(id))return reply(res,200,await mutate(user,'lesson-update',await readBody(req),id));
   if(parts.length===3&&method==='POST'&&kind==='lessons'&&parts[2]==='finish'&&isUUID(id))return reply(res,200,await mutate(user,'lesson-finish',await readBody(req),id));
   if(parts.length===3&&method==='POST'&&kind==='assignments'&&parts[2]==='submissions'&&isUUID(id)){
    const {fields,attachment}=await readMultipart(req);
    return reply(res,201,await submitStudent(user,id,fields,attachment));
   }
   if(parts.length===3&&method==='PATCH'&&kind==='submissions'&&parts[2]==='grade'&&isUUID(id))return reply(res,200,await mutate(user,'grade',await readBody(req),id));
   if(parts.length===3&&method==='GET'&&['submissions','materials'].includes(kind)&&parts[2]==='access'&&isUUID(id)){
    await downloadFile(user,id,kind==='materials'?'material':'submission');
    return reply(res,200,{url:(process.env.APP_ORIGIN||'http://127.0.0.1:4173')+'/api/v1/'+kind+'/'+id+'/download'});
   }
   if(parts.length===3&&method==='GET'&&['submissions','materials'].includes(kind)&&parts[2]==='download'&&isUUID(id)){
    const file=await downloadFile(user,id,kind==='materials'?'material':'submission');
    res.statusCode=200;res.setHeader('Content-Type',file.mime);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(file.file_name));res.end(file.bytes);return;
   }
   throw new ApiError(404,'No se encuentra esa función.');
  }catch(e){
   if(res.headersSent){res.end();return}
   // No imprimir correos, nombres de menores ni datos de formularios.
   const status=e instanceof ApiError?e.status:500;
   reply(res,status,{message:status===500?'Error interno. Inténtalo más tarde.':e.message});
  }
 });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.env.NODE_ENV==='production')ensure(process.env.APP_ORIGIN?.startsWith('https://'),'APP_ORIGIN HTTPS obligatorio en producción.');
 const port=Number(process.env.API_PORT||4173),app=createApp();
 app.listen(port,'0.0.0.0',()=>console.log('Unespacio Aula API en puerto '+port));
 let stopping=false;const shutdown=()=>{if(stopping)return;stopping=true;app.close(async()=>{try{await stopDb();process.exitCode=0;}catch{process.exitCode=1;}});setTimeout(()=>process.exit(1),10000).unref();};
 process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
}
