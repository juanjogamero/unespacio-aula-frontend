import {randomUUID} from 'node:crypto';
import {db,inTransaction} from './db.mjs';
import {ensure,isUUID} from './auth.mjs';
const roleTeacher=u=>u.role==='private-teacher'||u.role==='academy-teacher'||u.role==='academy-admin';
const str=(v,max=2000)=>typeof v==='string'?v.trim().slice(0,max):'';
const own=(u,record)=>ensure(record,'Registro inexistente o no autorizado.',404);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
const validDateTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(x)&&validDay(x.slice(0,10));
function nextWeeklyLocal(value,days){
 const date=new Date(value.slice(0,10)+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10)+value.slice(10,16);
}
const getRows=async(c,u)=>(await c.query('SELECT id,kind,payload FROM records WHERE workspace_id=$1 ORDER BY created_at,id',[u.workspace_id])).rows;
const unpack=rows=>Object.fromEntries(['student','group','topic','material','assignment','submission','lesson','notice','report','fee'].map(k=>[k+'s',rows.filter(r=>r.kind===k).map(r=>({id:r.id,...r.payload}))]));
export async function allRecords(u,c=db()){return unpack(await getRows(c,u))}
function canGroup(u,g){return u.role==='academy-admin'||u.role==='academy-teacher'&&g.teacherId===u.account_id||['student','family'].includes(u.role)&&g.studentIds.includes(u.student_id)}
function ownGroup(u,data,id){const g=data.groups.find(x=>x.id===id);ensure(g&&canGroup(u,g),'Clase no asignada.',403);return g}
function canTeachGroup(u,data,id){const g=ownGroup(u,data,id);ensure(roleTeacher(u),'Solo el profesorado puede modificar clases.',403);return g}
function target(u,data,input){
 ensure(Boolean(input.groupId)!==Boolean(input.studentId),'Elige alumno o grupo.');
 if(input.groupId){canTeachGroup(u,data,input.groupId);return}
 ensure(u.role==='private-teacher','La ficha individual pertenece al plan Profesor.',403);
 ensure(data.students.some(x=>x.id===input.studentId),'Alumno de otro espacio.',403);
}
function inputText(s,min,max,msg){const v=str(s,max+2);ensure(v.length>=min&&v.length<=max,msg);return v}
function validateUrl(raw){try{const u=new URL(String(raw));ensure(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password,'Enlace no permitido.');return u.href}catch{throw new Error('Introduce un enlace seguro y válido.')}}
async function insert(c,u,kind,payload){
 const id=randomUUID();await c.query('INSERT INTO records(id,workspace_id,kind,payload) VALUES($1,$2,$3,$4)',[id,u.workspace_id,kind,payload]);
 return {id,...payload};
}
async function replace(c,u,kind,id,payload){
 const r=await c.query("UPDATE records SET payload=$4,updated_at=now() WHERE id=$1 AND workspace_id=$2 AND kind=$3",[id,u.workspace_id,kind,payload]);
 ensure(r.rowCount===1,'Registro no disponible.',404);
}
export function view(u,data,csrfToken){
 const reader=['student','family'].includes(u.role),family=u.role==='family',owner=['private-teacher','academy-admin'].includes(u.role);
 const groups=data.groups.filter(g=>u.role==='private-teacher'?false:canGroup(u,g));
 const groupIds=new Set(groups.map(g=>g.id));
 const studentIds=new Set(reader?[u.student_id]:u.role==='academy-teacher'?groups.flatMap(g=>g.studentIds):data.students.map(x=>x.id));
 const students=data.students.filter(st=>studentIds.has(st.id));
 const allowed=r=>r.groupId?groupIds.has(r.groupId):r.studentId?studentIds.has(r.studentId):false;
 const assignments=data.assignments.filter(allowed),assignmentIds=new Set(assignments.map(x=>x.id));
 const submissions=data.submissions.filter(s=>assignmentIds.has(s.assignmentId)&&(!reader||s.studentId===u.student_id));
 const lessons=data.lessons.filter(allowed);
 const reports=(data.reports||[]).filter(r=>studentIds.has(r.studentId)&&(owner||family||u.role==='academy-teacher'&&r.authorId===u.account_id));
 return {
  csrfToken,
  session:{userId:u.userId,name:u.name,role:u.role,workspaceId:u.workspace_id,workspaceName:u.workspace_name,initials:u.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()},
  groups:reader?groups.map(g=>({...g,studentIds:g.studentIds.filter(id=>id===u.student_id)})):groups,
  students:reader?students.map(({id,name,level,initials,subjects,workspaceId})=>({id,name,level,initials,subjects,workspaceId})):students,
  topics:family?[]:data.topics.filter(x=>groupIds.has(x.groupId)),
  materials:family?[]:data.materials.filter(allowed),
  assignments:family?assignments.map(({id,studentId,groupId,title,subject,dueDate,maxScore})=>({id,studentId,groupId,title,subject,dueDate,maxScore,instructions:'',createdBy:''})):assignments,
  submissions:family?submissions.map(({id,assignmentId,studentId,status,submittedAt,score})=>({id,assignmentId,studentId,status,submittedAt,score,text:''})):submissions,
  lessons:reader?lessons.map(({summary,nextStep,preparation,attendedStudentIds,...l})=>({...l,attendedStudentIds:attendedStudentIds?.filter(id=>id===u.student_id)})):lessons,
  notices:data.notices.filter(n=>groupIds.has(n.groupId)),
  reports:u.role==='student'?[]:reports,fees:owner?(data.fees||[]):[]
 };
}
export async function mutate(u,op,input,id=null,file=null){
 ensure(roleTeacher(u)||['submit'].includes(op),'Esta acción requiere permisos de profesor.',403);
 return inTransaction(async c=>{
  await c.query('SELECT id FROM workspaces WHERE id=$1 FOR UPDATE',[u.workspace_id]);
  const data=await allRecords(u,c);
  if(op==='report-publish'){
   const allowed=view(u,data,null).students.some(st=>st.id===input.studentId);
   ensure(allowed,'Alumno no asignado.',403);
   ensure(validDay(input.week)&&new Date(input.week+'T12:00:00Z').getUTCDay()===1,'Selecciona el lunes de la semana.');
   const payload={studentId:input.studentId,week:input.week,text:inputText(input.text,3,4000,'Escribe un resumen para la familia.'),authorId:u.account_id,publishedAt:new Date().toISOString()};
   const previous=data.reports.find(r=>r.studentId===input.studentId&&r.week===input.week&&r.authorId===u.account_id);
   if(previous){await replace(c,u,'report',previous.id,payload);return {ok:true}}
   return insert(c,u,'report',payload);
  }
  if(op==='fee-set'){
   ensure(['private-teacher','academy-admin'].includes(u.role),'Solo responsables del centro pueden gestionar mensualidades.',403);
   ensure(data.students.some(st=>st.id===input.studentId),'Alumno no autorizado.',403);
   ensure(typeof input.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month),'Mes incorrecto.');
   ensure(Number.isSafeInteger(input.amountCents)&&input.amountCents>=0&&input.amountCents<=1000000&&typeof input.paid==='boolean','Importe o estado incorrecto.');
   const payload={studentId:input.studentId,month:input.month,amountCents:input.amountCents,paid:input.paid};
   const existing=data.fees.find(x=>x.studentId===input.studentId&&x.month===input.month);
   if(existing){await replace(c,u,'fee',existing.id,payload);return {ok:true}}
   return insert(c,u,'fee',payload);
  }
  if(op==='resource-share'){
   const scope=view(u,data,null);
   ensure(['assignment','material'].includes(input.kind),'Tipo de recurso no permitido.');
   const source=(input.kind==='assignment'?scope.assignments:scope.materials).find(x=>x.id===input.sourceId);
   ensure(source,'Recurso no disponible.',403);
   const ids=Array.isArray(input.targetIds)?[...new Set(input.targetIds)]:[];
   ensure(ids.length>0&&ids.length<=40,'Selecciona entre 1 y 40 destinatarios.');
   const targets=ids.map(targetId=>{
    if(u.role==='private-teacher'){
     const st=data.students.find(x=>x.id===targetId);
     ensure(st&&st.subjects.includes(input.subject),'Alumno o materia no disponible.',403);
     return {studentId:targetId,subject:input.subject};
    }
    const group=canTeachGroup(u,data,targetId);
    return {groupId:group.id,subject:group.subject};
   });
   if(input.kind==='assignment')ensure(validDay(input.dueDate),'Fecha de entrega no válida.');
   let attached;
   if(input.kind==='material'&&source.kind==='file'){
    attached=(await c.query('SELECT file_name,mime,bytes FROM private_files WHERE workspace_id=$1 AND record_id=$2 LIMIT 1',[u.workspace_id,source.id])).rows[0];
    ensure(attached,'El archivo original no está disponible.',404);
   }
   for(const to of targets){
    if(input.kind==='assignment'){
     await insert(c,u,'assignment',{...to,title:source.title,instructions:source.instructions,dueDate:input.dueDate,maxScore:10,createdBy:u.account_id});
    }else{
     const saved=await insert(c,u,'material',{...to,title:source.title,description:source.description,kind:source.kind,url:source.url,content:source.content,fileName:source.fileName});
     if(attached)await c.query('INSERT INTO private_files(workspace_id,record_id,file_name,mime,bytes) VALUES($1,$2,$3,$4,$5)',[u.workspace_id,saved.id,attached.file_name,attached.mime,attached.bytes]);
    }
   }
   return {ok:true,count:targets.length};
  }
  if(op==='study-block'){
   ensure(u.role==='private-teacher','Los bloques individuales pertenecen al plan Profesor.',403);
   ensure(validDateTime(input.start)&&validDateTime(input.end)&&new Date(input.end)>new Date(input.start)&&new Date(input.end)-new Date(input.start)<=4*3600000,'Fechas de clase incorrectas.');
   ensure(Array.isArray(input.students)&&input.students.length>0&&input.students.length<=25,'Selecciona de 1 a 25 alumnos.');
   const seen=new Set();
   for(const item of input.students){
    const st=data.students.find(x=>x.id===item.studentId);
    ensure(st&&st.subjects.includes(item.subject)&&!seen.has(st.id),'Alumno o materia no válido.',403);seen.add(st.id);
   }
   const dates=input.recurring===true?8:1;
   for(let i=0;i<dates;i++)for(const st of input.students){
    const start=nextWeeklyLocal(input.start,i*7),end=nextWeeklyLocal(input.end,i*7);
    ensure(!data.lessons.some(l=>l.studentId===st.studentId&&l.attendance!=='cancelada'&&l.start<end&&l.end>start),'Uno de los alumnos ya tiene clase en ese horario.',409);
   }
   for(let i=0;i<dates;i++)for(const st of input.students)await insert(c,u,'lesson',{studentId:st.studentId,subject:st.subject,start:nextWeeklyLocal(input.start,i*7),end:nextWeeklyLocal(input.end,i*7),recurring:input.recurring===true});
   return {ok:true,count:dates*input.students.length};
  }
  if(op==='student-create'||op==='student-update'){
   ensure(u.role==='academy-admin'||u.role==='private-teacher','No puedes editar alumnos.',403);
   const name=inputText(input.name,3,120,'Introduce un nombre.'),level=inputText(input.level,1,60,'Introduce el nivel.');
   const subjects=[...new Set((Array.isArray(input.subjects)?input.subjects:[]).map(x=>str(x,60)).filter(Boolean))].slice(0,12);
   ensure(subjects.length>0,'Añade alguna materia.');
   const payload={workspaceId:u.workspace_id,name,level,subjects,initials:name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()};
   if(op==='student-create')return insert(c,u,'student',payload);
   own(u,data.students.find(x=>x.id===id));await replace(c,u,'student',id,payload);return {ok:true};
  }
  if(op==='group-create'||op==='group-update'){
   ensure(u.role==='academy-admin','Solo administración puede crear grupos.',403);
   const name=inputText(input.name,3,120,'Nombre del grupo incorrecto.'),subject=inputText(input.subject,1,80,'Falta la materia.'),level=inputText(input.level,1,80,'Falta el nivel.');
   ensure(isUUID(input.teacherId),'Elige un docente.');
   const teacher=(await c.query("SELECT user_id FROM memberships WHERE workspace_id=$1 AND user_id=$2 AND role='academy-teacher'",[u.workspace_id,input.teacherId])).rows[0];
   ensure(teacher,'Profesor no autorizado.',403);
   ensure(Array.isArray(input.studentIds)&&input.studentIds.every(x=>data.students.some(st=>st.id===x)),'Hay alumnos ajenos al centro.');
   const payload={workspaceId:u.workspace_id,name,subject,level,description:str(input.description,1000),teacherId:input.teacherId,studentIds:[...new Set(input.studentIds)],color:['blue','teal','violet','rose'].includes(input.color)?input.color:'blue'};
   if(op==='group-update'){own(u,data.groups.find(g=>g.id===id));await replace(c,u,'group',id,payload);return {ok:true}}
   return insert(c,u,'group',payload);
  }
  if(op==='topic-create'||op==='topic-update'){
   if(op==='topic-create'){
    canTeachGroup(u,data,input.groupId);
    return insert(c,u,'topic',{groupId:input.groupId,title:inputText(input.title,2,100,'Título incorrecto.'),description:str(input.description,500),order:data.topics.filter(t=>t.groupId===input.groupId).length+1});
   }
   const topic=data.topics.find(x=>x.id===id);own(u,topic);canTeachGroup(u,data,topic.groupId);
   await replace(c,u,'topic',id,{groupId:topic.groupId,order:topic.order,title:inputText(input.title,2,100,'Título incorrecto.'),description:str(input.description,500)});return {ok:true};
  }
  if(op==='material-create'){
   target(u,data,input);
   ensure(['text','link','file'].includes(input.kind),'Tipo de material incorrecto.');
   if(input.topicId)ensure(data.topics.some(x=>x.id===input.topicId&&x.groupId===input.groupId),'Tema incorrecto.');
   if(input.kind==='file')ensure(file&&file.bytes.length>0&&file.bytes.length<=10*1024*1024,'Archivo vacío o demasiado grande.');
   const payload={groupId:input.groupId,studentId:input.studentId,subject:str(input.subject,80),topicId:input.topicId,title:inputText(input.title,2,120,'Falta el título.'),description:str(input.description,500),kind:input.kind,url:input.kind==='link'?validateUrl(input.url):undefined,content:input.kind==='text'?str(input.content,3000):undefined,fileName:file?.name};
   const saved=await insert(c,u,'material',payload);
   if(file)await c.query('INSERT INTO private_files(workspace_id,record_id,file_name,mime,bytes) VALUES($1,$2,$3,$4,$5)',[u.workspace_id,saved.id,file.name,file.mime,file.bytes]);
   return saved;
  }
  if(op==='assignment-create'){
   target(u,data,input);
   if(input.topicId)ensure(data.topics.some(x=>x.id===input.topicId&&x.groupId===input.groupId),'Tema incorrecto.');
   ensure(validDay(input.dueDate),'Fecha de entrega no válida.');
   return insert(c,u,'assignment',{groupId:input.groupId,studentId:input.studentId,topicId:input.topicId,subject:str(input.subject,80),title:inputText(input.title,2,120,'Título incorrecto.'),instructions:inputText(input.instructions,1,3000,'Añade instrucciones.'),dueDate:input.dueDate,maxScore:10,createdBy:u.account_id});
  }
  if(op==='lesson-create'||op==='lesson-update'){
   target(u,data,input);
   ensure(validDateTime(input.start)&&validDateTime(input.end)&&new Date(input.end)>new Date(input.start),'Fechas de clase incorrectas.');
   ensure(new Date(input.end)-new Date(input.start)<=4*3600000,'La sesión supera el máximo de cuatro horas.');
   const payload={groupId:input.groupId,studentId:input.studentId,subject:inputText(input.subject,1,80,'Indica la materia.'),start:input.start,end:input.end,summary:str(input.summary),nextStep:str(input.nextStep),preparation:str(input.preparation),recurring:input.recurring===true};
   if(op==='lesson-update'){
    const original=data.lessons.find(x=>x.id===id);own(u,original);target(u,data,original);
    // Conservar asistencia y notas de cierre si se edita una sesión.
    await replace(c,u,'lesson',id,{...original,...payload,id:undefined,attendance:original.attendance,attendedStudentIds:original.attendedStudentIds});return {ok:true};
   }
   const total=input.recurring?8:1;let first=null;
   for(let i=0;i<total;i++){
    const l=await insert(c,u,'lesson',{...payload,start:nextWeeklyLocal(input.start,i*7),end:nextWeeklyLocal(input.end,i*7)});
    if(!first)first=l;
   }
   return first;
  }
  if(op==='notice-create'){
   canTeachGroup(u,data,input.groupId);
   return insert(c,u,'notice',{groupId:input.groupId,title:inputText(input.title,3,120,'Asunto incorrecto.'),body:inputText(input.body,3,2000,'Mensaje incorrecto.'),date:new Date().toISOString().slice(0,10)});
  }
  if(op==='lesson-finish'){
   const lesson=data.lessons.find(x=>x.id===id);own(u,lesson);target(u,data,lesson);
   ensure(['realizada','ausencia','cancelada'].includes(input.attendance),'Estado incorrecto.');
   const summary=str(input.summary),nextStep=str(input.nextStep);
   ensure(input.attendance!=='realizada'||summary,'Explica brevemente lo trabajado.');
   const group=lesson.groupId?data.groups.find(g=>g.id===lesson.groupId):null;
   const attendance=Array.isArray(input.attendedStudentIds)?input.attendedStudentIds:[];
   ensure(group?attendance.every(s=>group.studentIds.includes(s)):attendance.length===0,'Asistencia de otro grupo.');
   if(input.homework){
    ensure(!lesson.attendance,'La sesión ya está cerrada. Añade tareas desde su ficha.',409);
    ensure(input.attendance==='realizada'&&validDay(input.homework.dueDate),'Comprueba la fecha de deberes.');
    inputText(input.homework.title,2,120,'Título de deberes incorrecto.');
    inputText(input.homework.instructions,1,3000,'Instrucciones de deberes incorrectas.');
   }
   const {id:ignore,...clean}=lesson;
   await replace(c,u,'lesson',id,{...clean,summary,nextStep,attendance:input.attendance,attendedStudentIds:group?attendance:[]});
   if(nextStep&&input.attendance==='realizada'){
    const next=data.lessons.filter(x=>x.id!==id&&x.groupId===lesson.groupId&&x.studentId===lesson.studentId&&x.subject===lesson.subject&&x.start>lesson.start).sort((a,b)=>a.start.localeCompare(b.start))[0];
    if(next&&!next.preparation){const {id:nId,...payload}=next;await replace(c,u,'lesson',next.id,{...payload,preparation:nextStep})}
   }
   if(input.homework)await insert(c,u,'assignment',{groupId:lesson.groupId,studentId:lesson.studentId,subject:lesson.subject,title:str(input.homework.title,120),instructions:str(input.homework.instructions,3000),dueDate:input.homework.dueDate,maxScore:10,createdBy:u.account_id});
   return {ok:true};
  }
  if(op==='grade'){
   const sub=data.submissions.find(x=>x.id===id);own(u,sub);
   const assignment=data.assignments.find(x=>x.id===sub.assignmentId);own(u,assignment);target(u,data,assignment);
   const score=Number(input.score);ensure(Number.isFinite(score)&&score>=0&&score<=10,'Nota entre 0 y 10.');
   const {id:ignore,...payload}=sub;
   await replace(c,u,'submission',id,{...payload,status:'reviewed',score:Math.round(score*10)/10,feedback:str(input.feedback,2000)});
   return {ok:true};
  }
  throw new Error('Acción no disponible.');
 });
}
export async function submitStudent(u,assignmentId,input,file=null){
 ensure(u.role==='student','Solo los alumnos pueden entregar tareas.',403);
 return inTransaction(async c=>{
  await c.query('SELECT id FROM workspaces WHERE id=$1 FOR UPDATE',[u.workspace_id]);
  const data=await allRecords(u,c),assignment=data.assignments.find(a=>a.id===assignmentId);
  own(u,assignment);
  const related=assignment.studentId===u.student_id||data.groups.some(g=>g.id===assignment.groupId&&g.studentIds.includes(u.student_id));
  ensure(related,'No tienes esta actividad asignada.',403);
  const text=str(input.text,10000);
  ensure(text||file,'Escribe una respuesta o adjunta un archivo.');
  const existing=data.submissions.find(s=>s.assignmentId===assignmentId&&s.studentId===u.student_id);
  ensure(!existing||existing.status!=='reviewed','La entrega ya está corregida.');
  const payload={assignmentId,studentId:u.student_id,text,status:'submitted',submittedAt:new Date().toISOString(),fileName:file?.name??existing?.fileName};
  if(existing){
   const {id,...old}=existing;await replace(c,u,'submission',id,{...old,...payload});
   if(file){await c.query('DELETE FROM private_files WHERE record_id=$1 AND workspace_id=$2',[id,u.workspace_id]);await c.query('INSERT INTO private_files(workspace_id,record_id,file_name,mime,bytes) VALUES($1,$2,$3,$4,$5)',[u.workspace_id,id,file.name,file.mime,file.bytes]);}
   return {ok:true};
  }
  const created=await insert(c,u,'submission',payload);
  if(file)await c.query('INSERT INTO private_files(workspace_id,record_id,file_name,mime,bytes) VALUES($1,$2,$3,$4,$5)',[u.workspace_id,created.id,file.name,file.mime,file.bytes]);
  return created;
 });
}
export async function downloadFile(u,recordId,kind){
 ensure(isUUID(recordId),'Archivo incorrecto.');
 const data=await allRecords(u);
 ensure(u.role!=='family','Las familias no acceden a archivos privados.',403);
 const filtered=view(u,data,null);
 const record=(kind==='material'?filtered.materials:filtered.submissions).find(x=>x.id===recordId);
 ensure(record,'No tienes permiso para este archivo.',403);
 const r=(await db().query('SELECT file_name,mime,bytes FROM private_files WHERE workspace_id=$1 AND record_id=$2 ORDER BY created_at DESC LIMIT 1',[u.workspace_id,recordId])).rows[0];
 ensure(r,'Archivo no disponible.',404);
 return r;
}
