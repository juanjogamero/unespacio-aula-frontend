import type {Gateway,Snapshot,Role,Topic,Assignment,Lesson,Material} from '../core/types.js';
import type {DevelopmentGateway} from '../core/development.js';
import {HttpGateway,HttpError} from '../core/http.js';
import {h,eDate,eTime,studentName} from './helpers.js';
import {icon} from './icons.js';
import {pageView} from './views.js';
import {welcome,contextualHelp,dismissWelcome,resetWelcome} from './guide.js';
import {localDay,isDay,monday,reportDraft,alerts} from '../core/followup.js';
import {calendarChoose,calendarMove,calendarMoveMonth,calendarGoToday,calendarSetView} from './calendar.js';
import {safeExternalUrl} from '../core/security.js';
import {applyPreferences,togglePreference} from '../core/preferences.js';

type ModalKind='new-student'|'new-group'|'edit-group'|'new-topic'|'edit-topic'|'new-material'|'new-student-material'|'new-assignment'|'new-student-assignment'|'new-lesson'|'prepare'|'finish-lesson'|'new-notice'|'edit-student'|'invite-student'|'invite-teacher'|'reuse-assignment'|'grade'|'material'|'invite-family'|'new-report'|'edit-fee'|'share-resource'|'study-block';
type Modal={kind:ModalKind;id:string};
const root=document.getElementById('app');
if(!root)throw new Error('No se ha encontrado el contenedor de la aplicación.');
const appRoot:HTMLElement=root;
const btn=(label:string,action:string,id:string,klass:string)=>`<button class="${klass}" type="button" data-action="${action}" data-id="${h(id)}">${label}</button>`;
const isDevelopment=document.documentElement.dataset.environment==='development'&&
 (location.hostname.endsWith('.github.io')||location.protocol==='file:'||['localhost','127.0.0.1','::1'].includes(location.hostname));
const gateway:Gateway=isDevelopment?new (await import('../core/development.js')).DevelopmentGateway():new HttpGateway();
let snapshot:Snapshot|null=null,modal:Modal|null=null,menu:'profile'|'notices'|null=null,toastText='',searchValue='',busy=false;
let lastFocus:HTMLElement|null=null;
let currentRoute='/inicio';
let authError='';
applyPreferences();
function parseRoute(){let hash='/inicio';try{hash=decodeURI(location.hash.slice(1)||'/inicio');}catch{hash='/inicio';}const [path,query]=hash.split('?');return {path:path||'/inicio',qs:new URLSearchParams(query||'')};}
function defaultRoute(s:Snapshot){return s.session.role==='private-teacher'?'/tarde':s.session.role==='academy-admin'?'/inicio':s.session.role==='student'?'/inicio':'/inicio';}
function navItems(s:Snapshot){const role=s.session.role;
 if(role==='family')return [{label:'Mi familia',url:'/inicio',ico:'home'}];
 if(role==='student')return [{label:'Mi aprendizaje',url:'/inicio',ico:'home'},{label:'Mis materias',url:'/materias',ico:'book'},{label:'Mis tareas',url:'/tareas',ico:'tasks'},{label:'Agenda',url:'/agenda',ico:'calendar'}];
 const daily=[{label:'Mi tarde',url:'/tarde',ico:'clock'},{label:'Agenda',url:'/agenda',ico:'calendar'},{label:'Entregas',url:'/entregas',ico:'tasks'}];
 const tools=[{label:'Familias',url:'/familias',ico:'users'},{label:'Recordatorios',url:'/recordatorios',ico:'bell'},{label:'Banco de ejercicios',url:'/biblioteca',ico:'folder'}];
 const fees={label:'Mensualidades',url:'/mensualidades',ico:'file'};
 if(role==='private-teacher')return [{label:'Mi tarde',url:'/tarde',ico:'clock'},{label:'Mis alumnos',url:'/alumnos',ico:'users'},...daily.slice(1),...tools,fees];
 if(role==='academy-admin')return [{label:'Panel del centro',url:'/inicio',ico:'home'},{label:'Grupos',url:'/clases',ico:'school'},{label:'Alumnos',url:'/alumnos',ico:'users'},...daily,...tools,fees];
 return [{label:'Inicio',url:'/inicio',ico:'home'},{label:'Mis clases',url:'/clases',ico:'school'},...daily,...tools];
}
function roleLabel(role:Role){return ({'academy-admin':'Administración','academy-teacher':'Docente de academia','private-teacher':'Profesor particular',student:'Alumno',family:'Familiar'})[role];}
function brand(){return '<span class="brand-symbol" aria-hidden="true"><i></i><i></i><i></i></span><span class="brand-name ua-brand-word">unespacio <small>AULA</small></span>';}
function nav(s:Snapshot){
 const items=navItems(s),role=s.session.role;
 const active=(url:string)=>currentRoute===url||currentRoute.startsWith(url+'/');
 const navLink=(item:{label:string;url:string;ico:string})=>{
  const count=item.url==='/entregas'?s.submissions.filter(x=>x.status==='submitted').length:0;
  return '<a href="#'+h(item.url)+'" class="nav-item '+(active(item.url)?'is-active':'')+'" '+(active(item.url)?'aria-current="page"':'')+' title="'+h(item.label)+'">'+icon(item.ico,19)+'<span>'+h(item.label)+'</span>'+(count?'<span class="nav-counter">'+count+'</span>':'')+'</a>';
 };
 const secondary=['/familias','/recordatorios','/biblioteca','/mensualidades'];
 const groups=[{title:role==='family'?'FAMILIA':role==='student'?'APRENDIZAJE':'TRABAJO DIARIO',items:items.filter(i=>!secondary.includes(i.url))},{title:'ORGANIZACIÓN',items:items.filter(i=>secondary.includes(i.url))}];
 return '<aside class="sidebar" id="primary-sidebar"><a href="#'+defaultRoute(s)+'" class="brand" aria-label="Unespacio Aula, ir al inicio">'+brand()+'</a>'+
 '<div class="ua-workspace"><span class="ua-workspace-icon">'+icon(role==='academy-admin'||role==='academy-teacher'?'school':role==='family'?'users':'book',19)+'</span><span class="ua-workspace-text"><strong>'+h(s.session.workspaceName)+'</strong><small>'+h(roleLabel(role))+'</small></span></div>'+
 '<div class="sidebar-scroll"><nav aria-label="Navegación principal">'+groups.filter(g=>g.items.length).map(g=>'<div class="ua-nav-group"><span class="sidebar-section-label">'+g.title+'</span>'+g.items.map(navLink).join('')+'</div>').join('')+'</nav></div>'+
 '<div class="sidebar-bottom"><a class="ua-help-link nav-item '+(active('/ayuda')?'is-active':'')+'" href="#/ayuda" '+(active('/ayuda')?'aria-current="page"':'')+' title="Ayuda y primeros pasos">'+icon('info',19)+'<span>Ayuda y primeros pasos</span></a><a class="ua-settings-link nav-item '+(active('/configuracion')?'is-active':'')+'" href="#/configuracion" '+(active('/configuracion')?'aria-current="page"':'')+' title="Configuración">'+icon('settings',19)+'<span>Configuración</span></a>'+
 '<button type="button" class="ua-account-switch" data-action="toggle-profile" aria-label="Opciones de cuenta" aria-expanded="'+(menu==='profile')+'"><span class="avatar small">'+h(s.session.initials)+'</span><span class="ua-account-name"><strong>'+h(s.session.name)+'</strong><small>Mi cuenta</small></span>'+icon('more',18)+'</button></div></aside>';
}
function header(s:Snapshot){
 const items=navItems(s),item=items.find(i=>currentRoute===i.url||currentRoute.startsWith(i.url+'/'));
 const label=item?.label||(currentRoute==='/ayuda'?'Ayuda':currentRoute==='/perfil'?'Mi perfil':currentRoute==='/configuracion'?'Configuración':currentRoute.startsWith('/actividades/')?'Actividad':'Unespacio Aula');
 const date=new Date().toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});
 const canSearch=s.session.role!=='family';
 return '<header class="topbar"><div class="ua-top-title"><button class="mobile-menu btn btn-icon" type="button" data-action="mobile-nav" aria-controls="primary-sidebar" aria-expanded="false" aria-label="Abrir menú">'+icon('menu')+'</button><span class="ua-top-workspace">'+h(s.session.workspaceName)+'</span><span class="ua-top-separator">/</span><strong>'+h(label)+'</strong></div>'+
 (canSearch?'<div class="search-holder"><label class="sr-only" for="global-search">Buscar en Unespacio Aula</label>'+icon('search',18)+'<input id="global-search" autocomplete="off" type="search" placeholder="Buscar…" value="'+h(searchValue)+'"/><div id="search-results" class="search-results" hidden></div>':'')+
 '<div class="top-controls"><span class="top-date">'+h(date)+'</span><button class="top-icon" type="button" data-action="toggle-notices" aria-label="Ver avisos" aria-expanded="'+(menu==='notices')+'" title="Avisos">'+icon('bell')+(s.notices.length?'<i class="ua-notice-dot" aria-hidden="true"></i>':'')+'</button><button class="profile-trigger" type="button" data-action="toggle-profile" aria-expanded="'+(menu==='profile')+'" aria-label="Opciones de cuenta"><span class="avatar small">'+h(s.session.initials)+'</span>'+icon('down',14)+'</button></div>'+
 (menu==='profile'?'<div class="top-dropdown profile-dropdown" role="dialog" aria-label="Opciones de cuenta"><div class="dropdown-user"><span class="avatar">'+h(s.session.initials)+'</span><div><strong>'+h(s.session.name)+'</strong><small>'+h(roleLabel(s.session.role))+'</small></div></div><a href="#/perfil">'+icon('user',17)+' Mi perfil</a><a href="#/configuracion">'+icon('settings',17)+' Configuración</a><button class="dropdown-signout" type="button" data-action="sign-out">'+icon('logout',17)+' Cerrar sesión</button><div class="dropdown-build">Versión 0.11.4</div></div>':'')+
 (menu==='notices'?'<div class="top-dropdown notice-dropdown" role="dialog" aria-label="Avisos recientes"><div class="surface-header"><h3>Avisos recientes</h3><button class="btn btn-icon" data-action="close-menu" aria-label="Cerrar avisos">'+icon('x',17)+'</button></div>'+(s.notices.length?s.notices.slice(0,5).map(n=>'<div class="notice-compact"><strong>'+h(n.title)+'</strong><p>'+h(n.body)+'</p><small>'+h(eDate(n.date))+'</small></div>').join(''):'<p class="muted">No hay avisos nuevos.</p>')+'</div>':'')+'</header>';
}
function formField(name:string,title:string,type='text',value='',extra=''){return `<label class="field"><span>${h(title)}</span><input name="${h(name)}" type="${type}" value="${h(value)}" ${extra}/></label>`;}
function localDateTime(value:Date){const p=(n:number)=>String(n).padStart(2,'0');return value.getFullYear()+'-'+p(value.getMonth()+1)+'-'+p(value.getDate())+'T'+p(value.getHours())+':'+p(value.getMinutes());}
function nextDayISO(){const d=new Date();d.setDate(d.getDate()+1);return localDateTime(d).slice(0,10)}
function nextClassTime(){const start=new Date();start.setMinutes(0,0,0);start.setHours(start.getHours()+1);return {start:localDateTime(start),end:localDateTime(new Date(start.getTime()+3600000))};}
function textarea(name:string,title:string,value='',required=false){return `<label class="field"><span>${h(title)}</span><textarea name="${h(name)}" rows="4" ${required?'required':''}>${h(value)}</textarea></label>`;}
function renderModal(s:Snapshot,m:Modal){const suggested=nextClassTime();const group=s.groups.find(g=>g.id===m.id),student=s.students.find(st=>st.id===m.id),topic=s.topics.find(t=>t.id===m.id),lesson=s.lessons.find(l=>l.id===m.id),submission=s.submissions.find(sub=>sub.id===m.id);const assigned=submission&&s.assignments.find(a=>a.id===submission.assignmentId);let title='';let body='';let form='';let submit='Guardar';
 switch(m.kind){
 case 'new-student':title='Añadir alumno';form='student';body=`<p class="muted">Crea una ficha única. Después podrás organizar sus materias y clases.</p>${formField('name','Nombre completo','text','','required minlength="3" maxlength="120"')}${formField('level','Curso o nivel educativo','text','','required maxlength="60" placeholder="Ej. 4.º Primaria"')}${formField('subjects','Materias (separadas por comas)','text','','required placeholder="Matemáticas, Inglés"')}`;submit='Crear ficha de alumno';break;
 case 'edit-student':title='Editar ficha de alumno';form='student-edit';body=`${formField('name','Nombre','text',student?.name||'','required minlength="3" maxlength="120"')}${formField('level','Nivel','text',student?.level||'','required')}${formField('subjects','Materias (separadas por comas)','text',student?.subjects.join(', ')||'','required')}`;submit='Actualizar alumno';break;
 case 'invite-student':case 'invite-teacher':case 'invite-family':title=m.kind==='invite-family'?'Invitar a una familia':'Invitar a '+(m.kind==='invite-teacher'?'un profesor':'un alumno');form='invite';body='<p class="muted">Se creará un enlace privado, válido durante 72 horas. La persona podrá activar su cuenta. Confirma la autorización necesaria antes de invitar a menores.</p><p><strong>'+(m.kind!=='invite-teacher'?h(student?.name||'Alumno'):'Profesor de academia')+'</strong></p><p class="muted">'+(isDevelopment?'En el entorno de pruebas no se crean invitaciones reales.':'Comparte el enlace únicamente con la persona autorizada.')+'</p>';submit='Generar enlace de invitación';break;
 case 'new-report':{
  if(!student)break;
  const raw=parseRoute().qs.get('semana')||monday(),week=isDay(raw)?monday(raw):monday();
  const old=(s.reports||[]).find(r=>r.studentId===student.id&&r.week===week&&r.authorId===s.session.userId);
  title='Resumen de '+student.name;form='publish-report';
  body='<p class="muted">Borrador automático para la semana del '+h(eDate(week,true))+'. Revisa que el texto sea adecuado y no incluya información de otros alumnos.</p><input type="hidden" name="week" value="'+h(week)+'">'+textarea('text','Resumen para la familia',old?.text||reportDraft(s,student.id,week),true)+'<label class="ua-checkbox-field"><input type="checkbox" name="approved" required> He revisado el resumen y autorizo su publicación a esta familia.</label>';
  submit='Publicar resumen';break;
 }
 case 'edit-fee':{
  const raw=parseRoute().qs.get('mes')||localDay().slice(0,7),month=/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)?raw:localDay().slice(0,7);
  const old=(s.fees||[]).find(x=>x.studentId===m.id&&x.month===month);
  title='Mensualidad de '+(student?.name||'alumno');form='fee';
  body='<p class="muted">Anotación manual del mes '+h(month)+'. No se realizará ningún cobro.</p><input type="hidden" name="month" value="'+h(month)+'">'+formField('amount','Cuota del mes (€)','number',old?(old.amountCents/100).toFixed(2):'','required min="0" max="10000" step="0.01"')+'<label class="ua-checkbox-field"><input type="checkbox" name="paid" '+(old?.paid?'checked':'')+'> La familia ya ha pagado</label>';
  submit='Guardar registro';break;
 }
 case 'share-resource':{
  const [kind,sourceId]=m.id.split(':');
  const source=kind==='assignment'?s.assignments.find(a=>a.id===sourceId):s.materials.find(x=>x.id===sourceId);
  if(!source)break;
  const individual=s.session.role==='private-teacher';
  const subjects=[...new Set(s.students.flatMap(x=>x.subjects))].sort();
  const recipients=individual?s.students.map(x=>({id:x.id,name:x.name,detail:x.level+' · '+x.subjects.join(', ')})):s.groups.map(g=>({id:g.id,name:g.name,detail:g.subject}));
  title=kind==='assignment'?'Asignar ejercicio':'Compartir recurso';form='share-resource';
  body='<p class="muted">Reutiliza «'+h(source.title)+'» en varios '+(individual?'alumnos':'grupos')+'. Comprueba que no contenga datos de otros alumnos.</p>'+
  (individual?'<label class="field"><span>Materia común a los destinatarios</span><select name="subject" required>'+subjects.map(x=>'<option value="'+h(x)+'" '+(x===source.subject?'selected':'')+'>'+h(x)+'</option>').join('')+'</select></label>':'')+
  '<fieldset class="field"><legend>Destinatarios</legend><div class="group-student-choices">'+recipients.map(x=>'<label><input type="checkbox" name="targets" value="'+h(x.id)+'"> '+h(x.name)+' · '+h(x.detail)+'</label>').join('')+'</div></fieldset>'+
  (kind==='assignment'?formField('dueDate','Fecha de entrega','date',nextDayISO(),'required'):'')+
  '<label class="ua-checkbox-field"><input type="checkbox" name="reviewed" required> He revisado el contenido antes de compartirlo.</label>';
  submit='Compartir con seleccionados';break;
 }
 case 'study-block':{
  const raw=parseRoute().qs.get('dia')||localDay(),day=isDay(raw)?raw:localDay();
  title='Programar clases de refuerzo';form='study-block';
  body='<p class="muted">Elige el horario y marca uno o varios alumnos. Cada uno tendrá su propia materia y seguimiento.</p>'+formField('start','Comienza','datetime-local',day+'T16:00','required')+formField('end','Termina','datetime-local',day+'T17:00','required')+
  '<fieldset class="field"><legend>Alumnos y materia de cada uno</legend><div class="ua10-block-picker">'+s.students.map(st=>'<div><label><input type="checkbox" name="students" value="'+h(st.id)+'"> '+h(st.name)+'</label><select name="subject-'+h(st.id)+'" aria-label="Materia de '+h(st.name)+'">'+st.subjects.map(sub=>'<option value="'+h(sub)+'">'+h(sub)+'</option>').join('')+'</select></div>').join('')+'</div></fieldset>'+
  '<label class="ua-checkbox-field"><input type="checkbox" name="recurring"> Repetir durante ocho semanas</label>';
  submit='Programar clases';break;
 }
 case 'new-group':if(!s.teachers?.length){title='Primero invita a un profesor';body='<p class="muted">Para crear un grupo necesitas un profesor responsable. Genera su invitación y, cuando active su cuenta, podrás asignarle el grupo.</p><div class="form-actions">'+btn('Invitar profesor','invite-teacher','','btn btn-solid')+'</div>';break;}title='Nuevo grupo';form='group';body=`<p class="muted">Organiza una clase para compartir temas y tareas con todo el grupo.</p>${formField('name','Nombre del grupo','text','','required placeholder="Matemáticas · 2.º ESO"')}${formField('subject','Asignatura','text','','required')}${formField('level','Nivel','text','','required')}<label class="field"><span>Profesor asignado</span><select name="teacherId" required>${(s.teachers||[{id:"nora",name:"Nora Reyes"}]).map(t=>`<option value="${h(t.id)}">${h(t.name)}</option>`).join("")}</select></label><label class="field"><span>Color de la clase</span><select name="color"><option value="blue">Azul</option><option value="teal">Turquesa</option><option value="violet">Violeta</option><option value="rose">Coral</option></select></label><fieldset class="field"><legend>Alumnos del grupo</legend><div class="group-student-choices">${s.students.map(st=>`<label><input type="checkbox" name="students" value="${h(st.id)}"> ${h(st.name)} · ${h(st.level)}</label>`).join('')}</div></fieldset>${textarea('description','Descripción (opcional)')}`;submit='Crear grupo';break;
 case 'edit-group':
  title='Editar grupo';form='group-edit';body=
  formField('name','Nombre del grupo','text',group?.name||'','required')+
  formField('subject','Asignatura','text',group?.subject||'','required')+
  formField('level','Nivel','text',group?.level||'','required')+
  '<label class="field"><span>Profesor responsable</span><select name="teacherId" required>'+
  (s.teachers||[{id:'nora',name:'Nora Reyes'}]).map(t=>'<option value="'+h(t.id)+'" '+(t.id===group?.teacherId?'selected':'')+'>'+h(t.name)+'</option>').join('')+
  '</select></label><label class="field"><span>Color</span><select name="color">'+
  (['blue','teal','violet','rose'] as const).map(col=>'<option value="'+col+'" '+(col===group?.color?'selected':'')+'>'+({blue:'Azul',teal:'Turquesa',violet:'Violeta',rose:'Coral'}[col])+'</option>').join('')+
  '</select></label><fieldset class="field"><legend>Alumnos matriculados</legend><div class="group-student-choices">'+
  s.students.map(st=>'<label><input type="checkbox" name="students" value="'+h(st.id)+'" '+(group?.studentIds.includes(st.id)?'checked':'')+'> '+h(st.name)+'</label>').join('')+'</div></fieldset>'+
  textarea('description','Descripción',group?.description||'');
  submit='Guardar grupo';break;
 case 'new-topic':title='Nuevo tema';form='topic';body=`<p class="muted">Organiza los materiales y tareas de ${h(group?.name||'la clase')}.</p>${formField('title','Título del tema','text','', 'required maxlength="100" minlength="2"')}${textarea('description','Descripción (opcional)')}`;submit='Crear tema';break;
 case 'edit-topic':title='Editar tema';form='topic-edit';body=`${formField('title','Título','text',topic?.title||'','required minlength="2" maxlength="100"')}${textarea('description','Descripción',topic?.description||'')}`;submit='Guardar tema';break;
 case 'new-material':case 'new-student-material':title='Añadir material';form='material';body=`<p class="muted">${h(topic?.title||student?.name||'Material educativo')}</p>${formField('title','Título','text','','required maxlength="120"')}<label class="field"><span>Tipo de recurso</span><select name="kind" id="material-kind"><option value="text">Explicación</option><option value="link">Enlace</option><option value="file">Archivo</option></select></label>${textarea('description','Descripción breve')}<div class="material-dynamic"><label class="field"><span>Contenido de la explicación</span><textarea rows="4" name="content"></textarea></label></div>`;submit='Añadir material';break;
 case 'new-assignment':case 'new-student-assignment':title='Crear actividad';form='assignment';body=`<p class="muted">Se publicará ${topic?'para el grupo':'para este alumno'}.</p>${formField('title','Título de la actividad','text','','required maxlength="120"')}${textarea('instructions','Instrucciones','',true)}${formField('dueDate','Fecha de entrega','date',nextDayISO(),'required')}`;submit='Publicar actividad';break;
 case 'reuse-assignment':{
 const old=s.assignments.find(a=>a.id===m.id);
 title='Reutilizar tarea';form='assignment-reuse';
 body='<p class="muted">Crea una nueva tarea a partir de la anterior, sin volver a escribir todo.</p>'+
 formField('title','Título','text',old?.title||'','required maxlength="120"')+
 textarea('instructions','Instrucciones',old?.instructions||'',true)+
 formField('dueDate','Nueva fecha de entrega','date',nextDayISO(),'required');
 submit='Crear nueva tarea';break;
 }
 case 'new-notice':title='Aviso para el grupo';form='notice';body=formField('title','Asunto','text','','required minlength="3" maxlength="120"')+textarea('body','Mensaje','',true);submit='Publicar aviso';break;
 case 'finish-lesson':{
 title='Terminar clase';form='finish-lesson';
 const groupOfLesson=lesson?.groupId?s.groups.find(g=>g.id===lesson.groupId):null;
 const members=groupOfLesson?.studentIds.map(id=>s.students.find(st=>st.id===id)).filter((st):st is NonNullable<typeof st>=>Boolean(st))||[];
 body='<p class="muted">Registra asistencia y lo trabajado. Si ya hay otra clase programada de esta materia, su preparación se actualizará con el objetivo indicado.</p>'+
 '<label class="field"><span>¿Cómo ha ido la clase?</span><select name="attendance"><option value="realizada" '+(!lesson?.attendance||lesson.attendance==='realizada'?'selected':'')+'>Realizada</option><option value="ausencia" '+(lesson?.attendance==='ausencia'?'selected':'')+'>No asistió / ausencia</option><option value="cancelada" '+(lesson?.attendance==='cancelada'?'selected':'')+'>Cancelada</option></select></label>'+
 (groupOfLesson?'<fieldset class="field"><legend>Alumnos presentes (marcar únicamente los presentes)</legend><div class="group-student-choices">'+members.map(st=>'<label><input type="checkbox" name="present" value="'+h(st.id)+'" '+(lesson?.attendedStudentIds?.includes(st.id)?'checked':'')+'/> '+h(st.name)+'</label>').join('')+'</div></fieldset>':'')+
 textarea('summary','Qué se ha trabajado',lesson?.summary||'')+
 textarea('nextStep','Objetivo para la próxima clase',lesson?.nextStep||'')+
 (lesson?.attendance?'<p class="muted">Si necesitas añadir más deberes, usa las actividades del alumno o grupo.</p>':'<div class="work-finish-homework"><strong>Deberes (opcional)</strong><p class="muted">Al completar estos campos, se crea una actividad para este alumno o grupo.</p>'+
 formField('homeworkTitle','Título de la tarea','text','','maxlength="120" placeholder="Ejercicios 4 y 5"')+
 textarea('homeworkInstructions','Instrucciones','')+
 formField('homeworkDue','Fecha de entrega','date',nextDayISO())+
 '</div>');
 submit='Guardar clase y seguimiento';break;
 }
 case 'prepare':title=lesson?'Preparar clase':'Programar clase';form='lesson';body=`<p class="muted">${h(lesson?.subject||'Clase')} · ${lesson?`${eDate(lesson.start)} ${eTime(lesson.start)}`:'Nueva sesión'}</p>${formField('subject','Materia','text',lesson?.subject||'','required')}${formField('start','Inicio','datetime-local',lesson?.start.slice(0,16)||suggested.start,'required')}${formField('end','Final','datetime-local',lesson?.end.slice(0,16)||suggested.end,'required')}${textarea('preparation','Preparación y objetivos',lesson?.preparation||'')}${textarea('summary','Qué se ha trabajado',lesson?.summary||'')}${textarea('nextStep','Para la siguiente sesión',lesson?.nextStep||'')}`;submit='Guardar preparación';break;
 case 'new-lesson':title='Programar clase';form='lesson';body=`<p class="muted">Indica la materia y el horario. Cuando termine, podrás registrar asistencia y lo trabajado desde Mi tarde.</p>${student?'<label class="field"><span>Materia</span><select name="subject" required>'+student.subjects.map(sub=>'<option value="'+h(sub)+'" '+(sub===(parseRoute().qs.get('materia')||student.subjects[0])?'selected':'')+'>'+h(sub)+'</option>').join('')+'</select></label>':formField('subject','Materia','text',group?.subject||'','required')}${formField('start','Inicio','datetime-local',suggested.start,'required')}${formField('end','Final','datetime-local',suggested.end,'required')}<label class="field ua-checkbox-field"><span><input type="checkbox" name="recurring"/> Repetir cada semana</span><small>Se programarán las ocho próximas sesiones semanales.</small></label>${textarea('summary','Qué se ha trabajado')}${textarea('nextStep','Para la siguiente sesión')}`;submit='Guardar sesión';break;
 case 'grade':title='Corregir entrega';form='grade';body=`<p class="muted">${h(submission?studentName(s,submission.studentId):'Alumno')} · ${h(assigned?.title||'Actividad')}</p><div class="student-response">${h(submission?.text||'No se ha incluido una respuesta de texto.')}</div>${submission?.fileName?`<p class="submission-attachment">${icon('file',16)} ${h(submission.fileName)} ${btn('Abrir archivo','open-submission',submission.id,'btn btn-outline btn-small')}</p>`:''}${formField('score','Calificación (0–10)','number',submission?.score?.toString()||'','required min="0" max="10" step="0.1"')}${textarea('feedback','Comentario de devolución',submission?.feedback||'')}`;submit='Publicar calificación';break;
 case 'material':{const material=s.materials.find(x=>x.id===m.id);title=material?.title||'Material';body=`<p class="muted">${h(material?.description||'')}</p>${material?.kind==='text'?`<div class="student-response">${h(material.content||'Sin contenido.')}</div>`:material?.kind==='link'?`<p>Enlace externo: ${h(material.url||'')}</p>`:`<p>${h(material?.fileName||'Archivo')}</p>${isDevelopment?'<p class="muted">Archivo de prueba guardado en este navegador. No utilices documentos reales.</p>':'<p class="muted">Archivo disponible para las personas autorizadas.</p>'}`}${material?.kind!=='text'?`<div class="form-actions">${btn('Abrir recurso','open-material',m.id,'btn btn-solid')}</div>`:''}`;break;}
 }
 const content=form?`<form data-form="${form}" data-id="${h(m.id)}">${body}<p class="ua-form-error" role="alert" hidden></p><div class="form-actions"><button class="btn btn-outline" type="button" data-action="close-modal">Cancelar</button><button class="btn btn-solid" type="submit">${submit}</button></div></form>`:body;
 return `<div class="modal-backdrop" data-action="close-modal"></div><div class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="dialog-head"><div><span class="eyebrow">UNESPACIO AULA</span><h2 id="modal-title">${h(title)}</h2></div><button class="btn btn-icon" type="button" data-action="close-modal" aria-label="Cerrar ventana">${icon('x')}</button></div>${content}</div>`;}
function render(){if(!snapshot)return;const parsed=parseRoute();currentRoute=parsed.path;const page=pageView(snapshot,parsed.path,parsed.qs);appRoot.innerHTML=`<button type="button" class="ua-skip" data-action="skip-main">Saltar al contenido</button><div class="shell ua-product-shell" id="shell">${nav(snapshot)}<button type="button" class="ua-nav-backdrop" data-action="mobile-nav" aria-label="Cerrar menú"></button><div class="main-column">${header(snapshot)}${isDevelopment?'<div class="ua-preview-banner">'+icon('info',14)+' Entorno de pruebas · Usa únicamente datos ficticios</div>':''}<main class="content" id="main-content" tabindex="-1">${welcome(snapshot,parsed.path)}${contextualHelp(snapshot,parsed.path)}${page}</main></div></div><div id="modal-root" class="modal-layer ${modal?'open':''}">${modal?renderModal(snapshot,modal):''}</div><div class="toast ${toastText?'visible':''}" role="status" aria-live="polite">${h(toastText)}</div>`;appRoot.classList.toggle('with-modal',!!modal);if(searchValue)updateSearch();}
let toastTimer:ReturnType<typeof setTimeout>|undefined;
function say(message:string){toastText=message;const toast=document.querySelector('.toast');if(toast){toast.textContent=message;toast.classList.add('visible');}clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toastText='';const current=document.querySelector('.toast');if(current){current.textContent='';current.classList.remove('visible');}},5000);}
async function reload(message?:string){snapshot=await gateway.getSnapshot();modal=null;menu=null;render();if(message)say(message);}
function openModal(kind:ModalKind,id:string){lastFocus=document.activeElement as HTMLElement;modal={kind,id};menu=null;render();document.querySelector<HTMLElement>('#modal-root input, #modal-root textarea, #modal-root button')?.focus();}
function closeModal(){modal=null;render();lastFocus?.focus({preventScroll:true});}
async function openMaterial(id:string){const m=snapshot?.materials.find(x=>x.id===id);if(!m)return;let url:string|null=null;if(m.kind==='link')url=safeExternalUrl(m.url||'');else if(gateway.openMaterial)url=await gateway.openMaterial(m);if(url){const link=document.createElement('a');link.href=url;link.rel='noopener noreferrer';link.target='_blank';link.click();if(url.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(url!),60000);}else say('No se ha podido abrir este archivo.');}
function updateSearch(){if(!snapshot)return;const panel=document.getElementById('search-results');if(!panel)return;const q=searchValue.toLocaleLowerCase('es-ES').trim();if(!q){panel.hidden=true;return;}
 const role=snapshot.session.role;const results=[...(['academy-admin','academy-teacher'].includes(role)?snapshot.groups:[]).map(g=>({label:g.name,details:'Clase',url:`/clases/${g.id}`})),...(['private-teacher','academy-admin'].includes(role)?snapshot.students:[]).map(s=>({label:s.name,details:'Alumno',url:`/alumnos/${s.id}`})),...snapshot.assignments.map(a=>({label:a.title,details:'Actividad',url:`/actividades/${a.id}`}))].filter(x=>x.label.toLocaleLowerCase('es-ES').includes(q)).slice(0,7);
 panel.hidden=false;panel.innerHTML=results.length?results.map(r=>`<a href="#${h(r.url)}"><span><strong>${h(r.label)}</strong><small>${h(r.details)}</small></span>${icon('right',16)}</a>`).join(''):'<div class="search-empty">Sin coincidencias</div>';
}
function validActionTarget(target:EventTarget|null){return target instanceof Element?target.closest<HTMLElement>('[data-action]'):null;}
appRoot.addEventListener('click',async e=>{const target=validActionTarget(e.target);if(!target){if(menu&&!(e.target instanceof Element&&e.target.closest('.top-dropdown'))){menu=null;render();}return;}
 const action=target.dataset.action||'',id=target.dataset.id||'';
 if(action==='dismiss-welcome'&&snapshot){dismissWelcome(snapshot);render();return;}
 if(action==='reset-welcome'&&snapshot){resetWelcome(snapshot);location.hash='#'+defaultRoute(snapshot);return;}
 if(action==='calendar-prev'||action==='calendar-next'){calendarMove(action==='calendar-next'?1:-1);render();return;}
 if(action==='calendar-prev-month'||action==='calendar-next-month'){calendarMoveMonth(action==='calendar-next-month'?1:-1);render();return;}
 if(action==='calendar-today'){calendarGoToday();render();return;}
 if(action==='calendar-select'){calendarChoose(id);render();return;}
 if(action==='calendar-view'){calendarSetView(id);render();return;}
 if(action==='close-modal'){closeModal();return;}if(action==='close-menu'){menu=null;render();return;}
 if(action==='toggle-profile'||action==='toggle-notices'){menu=menu===(action==='toggle-profile'?'profile':'notices')?null:action==='toggle-profile'?'profile':'notices';render();return;}
 if(action==='mobile-nav'){const shell=document.getElementById('shell');const open=shell?.classList.toggle('mobile-open');document.querySelector('.mobile-menu')?.setAttribute('aria-expanded',String(!!open));return;}
 if(action==='skip-main'){document.getElementById('main-content')?.focus();return;}
 if(action==='toggle-password'){const field=document.getElementById('signin-password') as HTMLInputElement|null;if(field){field.type=field.type==='password'?'text':'password';target.setAttribute('aria-pressed',String(field.type==='text'));target.textContent=field.type==='text'?'Ocultar':'Mostrar';}return;}
 if(action==='sign-out'){
  if(isDevelopment){(gateway as DevelopmentGateway).signOut();snapshot=null;menu=null;modal=null;location.hash='';authScreen();return;}
  try{await (gateway as HttpGateway).signOut();snapshot=null;menu=null;modal=null;location.hash='';authScreen();}
  catch(err){say(err instanceof Error?err.message:'No se ha podido cerrar la sesión.');}return;
 }
 if(action==='toggle-density'||action==='toggle-motion'||action==='toggle-large-text'){try{togglePreference(action==='toggle-density'?'compact':action==='toggle-motion'?'reduceMotion':'largeText');applyPreferences();render();say('Preferencia actualizada en este dispositivo.');}catch{say('No se ha podido guardar la preferencia.');}return;}
 if(action==='material'){openModal('material',id);return;}if(action==='open-material'){await openMaterial(id);return;}
 if(action==='open-submission'){
  const sub=snapshot?.submissions.find(x=>x.id===id);
  if(!sub||!gateway.openSubmission)return;
  try{const url=await gateway.openSubmission(sub);
   if(!url){say('El archivo no está disponible en este dispositivo.');return;}
   const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.click();
   if(url.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(err){say(err instanceof Error?err.message:'No se pudo abrir el archivo.');}return;
 }
 if(action==='copy-lesson-summary'&&snapshot){const l=snapshot.lessons.find(x=>x.id===id);if(!l||!l.summary)return say('Esta clase todavía no tiene seguimiento.');const content='Resumen de clase · '+l.subject+'\n'+eDate(l.start)+'\nTrabajado: '+l.summary+(l.nextStep?'\nPara la próxima: '+l.nextStep:'');try{await navigator.clipboard.writeText(content);say('Resumen copiado. Revísalo antes de compartirlo con una familia.')}catch{say('No se pudo copiar. Comprueba los permisos del navegador.')}return;}
 if(action==='copy-fee-reminder'&&snapshot){
  const fee=snapshot.fees?.find(f=>f.id===id&&!f.paid);
  if(!fee)return say('No hay una mensualidad pendiente.');
  const month=new Date(fee.month+'-01T12:00:00').toLocaleDateString('es-ES',{month:'long',year:'numeric'});
  const amount=(fee.amountCents/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
  try{await navigator.clipboard.writeText('Hola, os recordamos que tenemos anotada como pendiente la cuota de las clases de '+month+' ('+amount+'). Si ya la habéis abonado, por favor, avisadnos para actualizar el registro. Gracias.');say('Recordatorio copiado. Revísalo antes de compartirlo.')}
  catch{say('No se pudo copiar. Revisa los permisos del navegador.')}return;
 }
 if(snapshot?.session.role==='family')return;
 if(['new-group','edit-group','new-student','edit-student','invite-student','invite-teacher','invite-family','new-report','edit-fee','share-resource','study-block','new-topic','edit-topic','new-material','new-assignment','reuse-assignment','new-student-material','new-student-assignment','new-notice','finish-lesson','grade','prepare','new-lesson'].includes(action)){openModal(action as ModalKind,id);return;}
});
appRoot.addEventListener('input',e=>{const el=e.target;if(el instanceof HTMLInputElement&&el.id==='global-search'){searchValue=el.value;updateSearch();}});
appRoot.addEventListener('change',e=>{const el=e.target;if(el instanceof HTMLSelectElement&&el.id==='material-kind'){const dynamic=document.querySelector('.material-dynamic');if(!dynamic)return;dynamic.innerHTML=el.value==='text'?`<label class="field"><span>Contenido de la explicación</span><textarea rows="4" name="content"></textarea></label>`:el.value==='link'?`<label class="field"><span>Enlace</span><input name="url" type="url" placeholder="https://..." required></label>`:`<label class="field"><span>Archivo</span><input name="file" type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp" required><small>PDF, DOCX, TXT o imágenes · Máximo 10 MB.</small></label>`;}});
appRoot.addEventListener('submit',async e=>{const form=e.target;if(!(form instanceof HTMLFormElement))return;e.preventDefault();if(busy)return;
 if(form.dataset.form==='student-filter'){location.hash='#/alumnos?q='+encodeURIComponent(String(new FormData(form).get('q')||''));return;}
 if(form.dataset.form==='bank-filter'){location.hash='#/biblioteca?q='+encodeURIComponent(String(new FormData(form).get('q')||''));return;}
 if(form.dataset.form==='development-login'&&isDevelopment){
  const role=String(new FormData(form).get('role')||'') as Role;
  if(!(['academy-teacher','private-teacher','academy-admin','student','family'] as string[]).includes(role))return;
  (gateway as DevelopmentGateway).setRole(role);searchValue='';snapshot=await gateway.getSnapshot();modal=null;menu=null;
  location.hash=`#${defaultRoute(snapshot)}`;render();return;
 }

 if(form.dataset.form==='invite-activation'&&!isDevelopment){
  const fd=new FormData(form);busy=true;
  try{await (gateway as HttpGateway).activateInvitation(String(fd.get('code')||''),String(fd.get('name')||''),String(fd.get('email')||''),String(fd.get('password')||''));history.replaceState(null,'','/');authScreen('Cuenta activada. Ahora puedes iniciar sesión.');}
  catch(err){invitationScreen(err instanceof Error?err.message:'No se pudo activar la cuenta.');}finally{busy=false}return;
 }
 if(form.dataset.form==='sign-in'){
  if(isDevelopment){authError='El acceso con contraseña estará disponible al conectar el servidor. Para probar el entorno utiliza una de las cuentas de desarrollo.';authScreen();return;}
  const fd=new FormData(form);const email=String(fd.get('email')||'').trim();const password=String(fd.get('password')||'');
  busy=true;try{await (gateway as HttpGateway).signIn(email,password);snapshot=await gateway.getSnapshot();authError='';if(!location.hash)location.hash=`#${defaultRoute(snapshot)}`;render();}
  catch(err){authError=err instanceof Error?err.message:'No se ha podido iniciar sesión.';authScreen();}finally{busy=false;}return;
 }
 busy=true;const submitButton=form.querySelector<HTMLButtonElement>('button[type="submit"]');const originalButton=submitButton?.innerHTML;if(submitButton){submitButton.disabled=true;submitButton.classList.add('ua-submitting');submitButton.textContent='Guardando…';}const data=new FormData(form);const id=form.dataset.id||'',kind=form.dataset.form||'';try{
 if(kind==='student')await gateway.createStudent({name:String(data.get('name')||''),level:String(data.get('level')||''),subjects:String(data.get('subjects')||'').split(',').map(x=>x.trim()).filter(Boolean)});
 else if(kind==='student-edit')await gateway.updateStudent(id,{name:String(data.get('name')||''),level:String(data.get('level')||''),subjects:String(data.get('subjects')||'').split(',').map(x=>x.trim()).filter(Boolean)});
 else if(kind==='invite'){
  if(isDevelopment)throw new Error('Las invitaciones se enviarán desde la aplicación privada, no desde esta demostración.');
  if(!gateway.createInvite)throw new Error('Invitaciones no configuradas.');
  const role=modal?.kind==='invite-teacher'?'academy-teacher':modal?.kind==='invite-family'?'family':'student';
  const result=await gateway.createInvite(role,role==='academy-teacher'?undefined:id);
  try{await navigator.clipboard.writeText(result.url);await reload('Enlace privado copiado. Compártelo con la persona indicada.')}catch{window.prompt('Copia este enlace privado para enviarlo a la persona indicada:',result.url);await reload('Invitación creada.');}
  return;
 }
 else if(kind==='publish-report'){
  if(data.get('approved')!=='on')throw new Error('Revisa el resumen antes de publicarlo.');
  await gateway.publishReport({studentId:id,week:String(data.get('week')||''),text:String(data.get('text')||'')});
 }
 else if(kind==='fee'){
  const amount=String(data.get('amount')||'');if(!amount)throw new Error('Introduce un importe.');
  await gateway.setFee({studentId:id,month:String(data.get('month')||''),amountCents:Math.round(Number(amount)*100),paid:data.get('paid')==='on'});
 }
 else if(kind==='share-resource'){
  if(data.get('reviewed')!=='on')throw new Error('Revisa el contenido.');
  const [kind,sourceId]=id.split(':');if(!sourceId||(kind!=='assignment'&&kind!=='material'))throw new Error('Recurso incorrecto.');
  await gateway.shareResource({sourceId,kind,targetIds:data.getAll('targets').map(String),subject:String(data.get('subject')||''),dueDate:String(data.get('dueDate')||'')});
 }
 else if(kind==='study-block'){
  await gateway.saveStudyBlock({students:data.getAll('students').map(String).map(studentId=>({studentId,subject:String(data.get('subject-'+studentId)||'')})),start:String(data.get('start')||''),end:String(data.get('end')||''),recurring:data.get('recurring')==='on'});
  location.hash='#/tarde?dia='+encodeURIComponent(String(data.get('start')||'').slice(0,10));
 }
 else if(kind==='group'||kind==='group-edit'){
  const payload={name:String(data.get('name')||''),subject:String(data.get('subject')||''),level:String(data.get('level')||''),teacherId:String(data.get('teacherId')||''),studentIds:data.getAll('students').map(String),color:String(data.get('color')||'blue') as 'blue'|'teal'|'violet'|'rose',description:String(data.get('description')||'')};
  if(kind==='group-edit')await gateway.updateGroup(id,payload);else await gateway.createGroup(payload);
 }
 else if(kind==='notice')await gateway.publishNotice({groupId:id,title:String(data.get('title')||''),body:String(data.get('body')||'')});
 else if(kind==='topic')await gateway.createTopic({groupId:id,title:String(data.get('title')||''),description:String(data.get('description')||'')});
 else if(kind==='topic-edit')await gateway.updateTopic(id,{title:String(data.get('title')||''),description:String(data.get('description')||'')});
 else if(kind==='material'){const topic=snapshot?.topics.find(t=>t.id===id),student=snapshot?.students.find(st=>st.id===id);const materialKind=String(data.get('kind')) as 'text'|'link'|'file';const file=data.get('file');const raw={title:String(data.get('title')||''),description:String(data.get('description')||''),kind:materialKind,...(topic?{groupId:topic.groupId,topicId:topic.id}:{studentId:student?.id,subject:parseRoute().qs.get('materia')||student?.subjects[0]||''}),content:String(data.get('content')||''),url:String(data.get('url')||''),...(file instanceof File&&file.size?{file}:{} )};await gateway.addMaterial(raw);}
 else if(kind==='assignment'){const topic=snapshot?.topics.find(t=>t.id===id),student=snapshot?.students.find(st=>st.id===id);await gateway.addAssignment({title:String(data.get('title')||''),instructions:String(data.get('instructions')||''),dueDate:String(data.get('dueDate')||''),...(topic?{topicId:topic.id,groupId:topic.groupId}:{studentId:student?.id,subject:parseRoute().qs.get('materia')||student?.subjects[0]||''})});}
 else if(kind==='assignment-reuse'){
  const old=snapshot?.assignments.find(x=>x.id===id);if(!old)throw new Error('Tarea original no disponible.');
  await gateway.addAssignment({groupId:old.groupId,studentId:old.studentId,topicId:old.topicId,subject:old.subject,title:String(data.get('title')||''),instructions:String(data.get('instructions')||''),dueDate:String(data.get('dueDate')||'')});
 }
 else if(kind==='finish-lesson'){
  const title=String(data.get('homeworkTitle')||'').trim(),instructions=String(data.get('homeworkInstructions')||'').trim();
  await gateway.finishLesson({lessonId:id,attendance:String(data.get('attendance')||'realizada') as 'realizada'|'ausencia'|'cancelada',attendedStudentIds:data.getAll('present').map(String),summary:String(data.get('summary')||''),nextStep:String(data.get('nextStep')||''),...(title||instructions?{homework:{title,instructions,dueDate:String(data.get('homeworkDue')||'')}}:{})});
 }
 else if(kind==='submit'){const file=data.get('file');await gateway.submit({assignmentId:id,text:String(data.get('text')||''),...(file instanceof File&&file.size?{file}:{})});}
 else if(kind==='grade')await gateway.grade({submissionId:id,score:Number(data.get('score')),feedback:String(data.get('feedback')||'')});
 else if(kind==='lesson'){const l=snapshot?.lessons.find(x=>x.id===id),g=snapshot?.groups.find(x=>x.id===id),st=snapshot?.students.find(x=>x.id===id);const payload={subject:String(data.get('subject')||''),start:String(data.get('start')||''),end:String(data.get('end')||''),summary:String(data.get('summary')||''),preparation:String(data.get('preparation')||''),nextStep:String(data.get('nextStep')||''),...(l?.groupId||g?.id?{groupId:l?.groupId||g?.id}:{}),...(l?.studentId||st?.id?{studentId:l?.studentId||st?.id}:{}),recurring:l?!!l.recurring:data.get('recurring')==='on'};if(new Date(payload.end).getTime()<=new Date(payload.start).getTime())throw new Error('La finalización debe ser posterior al inicio.');if(l)await gateway.updateLesson(l.id,payload);else await gateway.saveLesson(payload);}
 const messages:Record<string,string>={student:'Alumno añadido. Ya puedes programar sus clases.', 'student-edit':'Ficha actualizada.',group:'Grupo creado. Ya puedes añadir temas y programar clases.','group-edit':'Grupo actualizado.',topic:'Tema creado. Puedes añadir materiales y tareas.',material:'Material guardado y disponible para sus destinatarios.',assignment:'Tarea publicada. Aparecerá en el espacio del alumnado.','assignment-reuse':'Nueva tarea publicada.','study-block':'Clases programadas. Puedes verlas en Mi tarde.','finish-lesson':'Clase registrada y seguimiento guardado.','publish-report':'Resumen publicado en el espacio familiar.',fee:'Mensualidad actualizada.','share-resource':'Recurso compartido con los destinatarios seleccionados.',submit:'Tarea entregada. Puedes consultar su corrección aquí.',grade:'Calificación publicada.',lesson:'Clase guardada en la agenda.',notice:'Aviso publicado.'};
 await reload(messages[kind]||'Cambios guardados correctamente.');
 }catch(error){const message=error instanceof Error?error.message:'No se ha podido guardar.';const errorEl=form.querySelector<HTMLElement>('.ua-form-error');if(errorEl){errorEl.hidden=false;errorEl.textContent=message;}else say(message);}finally{busy=false;if(submitButton){submitButton.disabled=false;submitButton.classList.remove('ua-submitting');if(originalButton!==undefined)submitButton.innerHTML=originalButton;}}
});
window.addEventListener('hashchange',()=>{modal=null;menu=null;searchValue='';render();window.scrollTo({top:0,behavior:'instant'});});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const shell=document.getElementById('shell');if(shell?.classList.contains('mobile-open')){shell.classList.remove('mobile-open');document.querySelector('.mobile-menu')?.setAttribute('aria-expanded','false');}if(modal){e.preventDefault();closeModal();}else if(menu){menu=null;render();}}if(e.key==='Tab'&&modal){const focusable=[...document.querySelectorAll<HTMLElement>('#modal-root button, #modal-root input, #modal-root textarea, #modal-root select')].filter(x=>!x.hasAttribute('disabled'));if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});
function authScreen(message=''){
 const error=authError||message;
 const choices:[Role,string,string][]=[
  ['academy-teacher','Nora Reyes','Profesora de academia'],
  ['private-teacher','Daniel Ruiz','Profesor particular'],
  ['academy-admin','Ana Cortés','Administradora del centro'],
  ['student','Lucía Martín','Alumna'],
  ['family','Carmen Martín','Familiar de Lucía']
 ];
 appRoot.innerHTML=`<div class="login-shell ua-login-shell ua-original-login">
  <section class="login-aside" aria-label="Bienvenida a Unespacio Aula">
   <div class="login-brand">${brand()}</div>
   <div class="login-aside-copy"><span class="login-kicker">EL ESPACIO DE TRABAJO PARA ENSEÑAR</span><h1>Cada clase,<br>en su lugar<span>.</span></h1><p>Alumnos, grupos, sesiones, materiales y tareas. Todo conectado para que puedas centrarte en enseñar.</p></div>
   <div class="login-feature-list" aria-label="Qué puedes hacer en Unespacio Aula">
    <div><span>01</span><strong>Prepara la siguiente sesión</strong><small>Sin perder de vista la anterior.</small></div>
    <div><span>02</span><strong>Comparte materiales y tareas</strong><small>Desde el alumno o desde su grupo.</small></div>
    <div><span>03</span><strong>Continúa donde lo dejaste</strong><small>Una agenda, un espacio, menos pasos.</small></div>
   </div>
   <div class="login-aside-foot">UNESPACIO AULA <span aria-hidden="true">·</span> UN ESPACIO PARA ENSEÑAR</div>
  </section>
  <main class="login-main"><div class="login-panel ua-access-panel"><div class="login-top-label"><span class="login-badge">ACCESO A TU ESPACIO</span><span class="login-flourish" aria-hidden="true">✳</span></div>
    <h2>Bienvenido de nuevo.</h2><p class="login-intro">Retoma tus clases justo donde las dejaste.</p>
    ${isDevelopment?`<form class="login-form" data-form="development-login">
       <label for="workspace-account">Perfil de prueba
        <select id="workspace-account" name="role" required>${choices.map(([id,name,role])=>`<option value="${h(id)}">${h(name)} · ${h(role)}</option>`).join('')}</select>
       </label>
       <button class="login-submit" type="submit">Acceder al espacio ${icon('right',18)}</button>
      </form><p class="environment-explanation">Entorno de pruebas: utiliza únicamente datos ficticios. Los cambios se guardan en este navegador.</p>`:
      `<form class="login-form" data-form="sign-in" autocomplete="on">
       <label for="signin-email">Correo electrónico<input id="signin-email" type="email" name="email" placeholder="nombre@tuacademia.es" autocomplete="username" required maxlength="254"></label>
       <label for="signin-password">Contraseña<span class="ua-password-field"><input id="signin-password" type="password" name="password" placeholder="Introduce tu contraseña" autocomplete="current-password" required maxlength="128"><button type="button" data-action="toggle-password" aria-pressed="false">Mostrar</button></span></label>
       <button class="login-submit" type="submit">Acceder al espacio ${icon('right',18)}</button>
      </form><p class="environment-explanation">¿Necesitas acceso? Contacta con el responsable de tu espacio educativo.</p>`}
    ${error?`<div class="login-error" role="alert">${icon('info',16)}${h(error)}</div>`:''}
    <div class="login-footnote">UNESPACIO AULA <span>·</span> DOCENCIA SIN COMPLICACIONES</div>
   </div></main>
  </div>`;
}
function invitationScreen(error=''){
 const code=new URLSearchParams(location.search).get('code')||'';
 appRoot.innerHTML='<main class="ua-invite-activation"><section class="surface padded-section ua-invite-card"><span class="work-overline">UNESPACIO AULA</span><h1>Activar mi acceso</h1><p>Has recibido una invitación a un espacio educativo. Completa tus datos para acceder.</p>'+
 (error?'<p role="alert" class="login-error">'+h(error)+'</p>':'')+
 '<form data-form="invite-activation"><input type="hidden" name="code" value="'+h(code)+'"><label class="field"><span>Nombre</span><input name="name" required minlength="2" maxlength="120" autocomplete="name"></label><label class="field"><span>Correo electrónico</span><input name="email" type="email" required autocomplete="email"></label><label class="field"><span>Contraseña (mínimo 12 caracteres)</span><input name="password" type="password" required minlength="12" maxlength="128" autocomplete="new-password"></label><button class="btn btn-solid" type="submit">Activar mi cuenta</button></form><p class="muted">Si eres menor, activa la cuenta con autorización de tu responsable legal y siguiendo las indicaciones del centro.</p></section></main>';
}
export async function start(){
 if(!isDevelopment&&location.pathname==='/activar'){invitationScreen();return;}
 if(isDevelopment){
  const dev=gateway as DevelopmentGateway;
  if(dev.getRole()){
   try{snapshot=await gateway.getSnapshot();if(!location.hash)location.hash=`#${defaultRoute(snapshot)}`;render();}catch{snapshot=null;authScreen();}
  }else authScreen();
  return;
 }
 try{snapshot=await gateway.getSnapshot();if(!location.hash)location.hash=`#${defaultRoute(snapshot)}`;render();}
 catch(e){snapshot=null;if(e instanceof HttpError&&e.status===401)authScreen();else authScreen('No se ha podido conectar con Aula. Comprueba tu conexión e inténtalo de nuevo.');}
}
