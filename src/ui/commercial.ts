import type {Snapshot,Lesson} from '../core/types.js';
import {h,eDate,eTime,pill} from './helpers.js';
import {icon} from './icons.js';
import {localDay,shiftDay,monday,isDay,belongs,weeklyData,pendingTasks,lessonLabel,alerts,attendanceFor} from '../core/followup.js';
const button=(label:string,action:string,id='',solid=false)=>'<button type="button" class="btn '+(solid?'btn-solid':'btn-outline')+' btn-small" data-action="'+action+'" data-id="'+h(id)+'">'+h(label)+'</button>';
const link=(label:string,route:string)=>'<a class="btn btn-outline btn-small" href="#'+h(route)+'">'+h(label)+'</a>';
const empty=(title:string,body:string)=>'<div class="ua10-empty"><strong>'+h(title)+'</strong><p>'+h(body)+'</p></div>';
const heading=(k:string,title:string,description:string,action='')=>'<header class="ua10-head"><div><span class="work-overline">'+h(k)+'</span><h1>'+h(title)+'</h1><p>'+h(description)+'</p></div>'+action+'</header>';
const stat=(number:string|number,title:string,sub='')=>'<div class="ua10-stat"><span>'+h(title)+'</span><strong>'+h(String(number))+'</strong>'+(sub?'<small>'+h(sub)+'</small>':'')+'</div>';
const dayNav=(path:string,key:string,day:string,step=1)=>'<div class="ua10-date-nav">'+link('‹ Anterior',path+'?'+key+'='+shiftDay(day,-step))+'<strong>'+h(eDate(day,true))+'</strong>'+link('Siguiente ›',path+'?'+key+'='+shiftDay(day,step))+'</div>';
function lessonStatus(l:Lesson){return l.attendance==='realizada'?pill('Cerrada','green'):l.attendance==='ausencia'?pill('Ausencia','rose'):l.attendance==='cancelada'?pill('Cancelada','neutral'):pill('Sin cerrar','blue')}
export function afternoonPage(s:Snapshot,qs:URLSearchParams){
 const raw=qs.get('dia')||localDay(),day=isDay(raw)?raw:localDay();
 const rows=s.lessons.filter(l=>l.start.slice(0,10)===day).sort((a,b)=>a.start.localeCompare(b.start));
 const ids=new Set(rows.flatMap(l=>l.studentId?[l.studentId]:s.groups.find(g=>g.id===l.groupId)?.studentIds||[]));
 const blocks=new Map<string,Lesson[]>();
 rows.forEach(l=>{const key=l.start.slice(11,16)+' – '+l.end.slice(11,16);blocks.set(key,[...(blocks.get(key)||[]),l])});
 const next=s.lessons.filter(l=>l.start.slice(0,10)>day&&!l.attendance).sort((a,b)=>a.start.localeCompare(b.start))[0];
 const pastOpen=s.lessons.filter(l=>l.start.slice(0,10)<day&&l.start.slice(0,10)>=shiftDay(day,-7)&&!l.attendance).sort((a,b)=>b.start.localeCompare(a.start));
 const card=(l:Lesson)=>{
  const previous=s.lessons.filter(p=>p.id!==l.id&&p.studentId===l.studentId&&p.groupId===l.groupId&&p.subject===l.subject&&p.start<l.start&&p.summary).sort((a,b)=>b.start.localeCompare(a.start))[0];
  const target=l.studentId?s.students.find(st=>st.id===l.studentId):null;
  const group=s.groups.find(g=>g.id===l.groupId);
  const targetIds=l.studentId?[l.studentId]:group?.studentIds||[];
  const pending=targetIds.reduce((n,id)=>n+pendingTasks(s,id,day).length,0);
  const subject=l.subject.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const matter=group?.color&&['blue','violet','teal','rose'].includes(group.color)?group.color:/ingles|lengua|idioma|frances/.test(subject)?'teal':/ciencia|fisica|quimica|biologia/.test(subject)?'violet':/historia|social|arte/.test(subject)?'rose':'blue';
  return '<article class="ua10-lesson" data-matter="'+matter+'"><div class="ua10-lesson-title"><span class="ua10-avatar">'+h(target?.initials||group?.subject.slice(0,2).toUpperCase()||'CL')+'</span><div><h3>'+h(lessonLabel(s,l))+'</h3><span>'+h(l.subject)+(target?' · '+h(target.level):'')+'</span></div>'+lessonStatus(l)+'</div>'+
  (group?'<div class="ua10-group-roster">'+group.studentIds.map(id=>'<span>'+h(s.students.find(st=>st.id===id)?.name||'Alumno')+'</span>').join('')+'</div>':'')+
  '<div class="ua10-lesson-note"><small>PARA ESTA CLASE</small><p>'+h(l.preparation||previous?.nextStep||'Añade el objetivo de la sesión.')+'</p>'+(previous?.summary?'<small>ÚLTIMA SESIÓN</small><p>'+h(previous.summary)+'</p>':'')+(pending?'<small>'+pending+' tareas pendientes de entrega</small>':'')+'</div>'+
  '<div class="ua10-actions">'+button('Preparar clase','prepare',l.id)+button(l.attendance?'Editar cierre':'Terminar clase','finish-lesson',l.id,true)+'</div></article>';
 };
 const week=monday(day);
 const weekdays=Array.from({length:7},(_,i)=>shiftDay(week,i));
 const closed=rows.filter(l=>!!l.attendance).length;
 const review=s.submissions.filter(x=>x.status==='submitted').length;
 const active=rows.filter(l=>!l.attendance).length;
 const countDue=s.students.reduce((n,st)=>n+pendingTasks(s,st.id,day).length,0);
 const calendarStrip='<div class="ua-week-strip">'+weekdays.map(d=>{
  const count=s.lessons.filter(l=>l.start.slice(0,10)===d&&l.attendance!=='cancelada').length;
  const date=new Date(d+'T12:00:00');
  return '<a href="#/tarde?dia='+d+'" class="ua-week-day '+(d===day?'is-selected':'')+'" '+(d===day?'aria-current="date"':'')+'><span>'+h(date.toLocaleDateString('es-ES',{weekday:'short'}))+'</span><strong>'+date.getDate()+'</strong><small>'+count+' '+(count===1?'clase':'clases')+'</small></a>';
 }).join('')+'</div>';
 const past=pastOpen.slice(0,7).map(l=>'<div class="ua10-list-row"><div><strong>'+h(lessonLabel(s,l))+'</strong><small>'+h(eDate(l.start))+' · '+h(l.subject)+'</small></div>'+button('Cerrar','finish-lesson',l.id,true)+'</div>').join('');
 const title=s.session.role==='academy-admin'?'Jornada del centro':'Mi tarde';
 return '<div class="ua10-page ua10-afternoon ua-day-workspace">'+heading('AGENDA DE TRABAJO',title,'Planifica las sesiones, revisa los objetivos y registra lo trabajado.',s.session.role==='private-teacher'?(s.students.length?button('Programar clases','study-block','',true):button('Añadir primer alumno','new-student','',true)):link('Ver grupos','/clases'))+
 '<div class="ua-kpi-bar ua-kpi-four"><div><span>'+icon('users',18)+' Alumnos previstos</span><strong>'+ids.size+'</strong></div><div><span>'+icon('clock',18)+' Sesiones sin cerrar</span><strong>'+active+'</strong></div><div><span>'+icon('check',18)+' Registradas</span><strong>'+closed+' / '+rows.length+'</strong></div><a href="#/entregas"><span>'+icon('tasks',18)+' Por corregir</span><strong>'+review+'</strong></a></div>'+
 '<div class="surface ua-week-panel">'+dayNav('/tarde','dia',day,7)+calendarStrip+'<div class="ua-week-bottom"><span>'+h(eDate(day,true))+' · '+rows.length+' sesiones</span>'+link('Hoy','/tarde')+'</div></div>'+
 '<div class="ua-day-layout"><section class="surface ua10-panel ua-day-schedule"><div class="ua-schedule-heading"><h2>Horario del día</h2><span>'+rows.length+' sesiones</span></div>'+
 ([...blocks.entries()].map(([time,list])=>'<section class="ua10-time-block"><div class="ua10-block-title">'+icon('clock',18)+'<strong>'+h(time)+'</strong><span>'+list.length+' sesiones</span></div><div class="ua10-lesson-grid">'+list.map(card).join('')+'</div></section>').join('')||empty('No tienes clases para este día',s.session.role==='private-teacher'&&!s.students.length?'Añade primero un alumno para poder programar sus clases.':'Selecciona otro día de la semana o programa una clase.')+(next?link('Ir a la próxima clase · '+eDate(next.start),'/tarde?dia='+next.start.slice(0,10)):''))+
 '</section><aside class="ua10-stack"><section class="surface ua10-panel ua-day-summary"><h2>Por hacer</h2><a href="#/entregas"><span>'+icon('tasks',19)+' Entregas por corregir</span><strong>'+review+'</strong></a><a href="#/recordatorios"><span>'+icon('bell',19)+' Tareas pendientes</span><strong>'+countDue+'</strong></a><a href="#/familias"><span>'+icon('users',19)+' Resúmenes semanales</span>'+icon('right',16)+'</a></section><section class="surface ua10-panel"><h2>Seguimiento pendiente</h2><p class="muted">Sesiones de los últimos siete días sin registrar.</p>'+(past||empty('Todo al día','No hay sesiones anteriores pendientes de cierre.'))+'</section></aside></div></div>';

}
export function familyReportsPage(s:Snapshot,qs:URLSearchParams){
 const raw=qs.get('semana')||monday(),week=isDay(raw)?monday(raw):monday();
 const owner=s.session.role==='academy-admin'||s.session.role==='private-teacher';
 return '<div class="ua10-page ua10-reports">'+heading('SEGUIMIENTO Y COMUNICACIÓN','Familias','Prepara un resumen semanal a partir de lo registrado. Revísalo antes de publicarlo.')+
 '<section class="surface ua10-panel">'+dayNav('/familias','semana',week,7)+'<p class="muted">Semana del '+h(eDate(week))+' al '+h(eDate(shiftDay(week,6)))+'. Los informes publicados se ven únicamente en la cuenta familiar autorizada.</p>'+
 (s.students.map(st=>{
 const d=weeklyData(s,st.id,week),published=(s.reports||[]).filter(r=>r.studentId===st.id&&r.week===week),mine=published.find(r=>r.authorId===s.session.userId);
 return '<div class="ua10-family-row"><div class="ua10-lesson-title"><span class="ua10-avatar">'+h(st.initials)+'</span><div><h3>'+h(st.name)+'</h3><span>'+h(st.level)+'</span></div>'+pill(published.length?'Publicado':'Por revisar',published.length?'green':'neutral')+'</div><div class="ua10-mini-stats"><span>'+d.completed+' asistidas</span><span>'+d.absences+' ausencias</span><span>'+d.delivered+' / '+d.tasks.length+' tareas</span></div>'+
 (mine?'<p class="ua10-report-text">'+h(mine.text)+'</p>':'')+
 '<div class="ua10-actions">'+button(mine?'Editar resumen':'Preparar resumen','new-report',st.id,true)+(owner?button('Invitar familia','invite-family',st.id):'')+'</div></div>';
 }).join('')||empty('Aún no tienes alumnos','Añade alumnos para generar su seguimiento.'))+'</section></div>';
}
export function familyHome(s:Snapshot){
 const st=s.students[0];if(!st)return '<div class="ua10-page">'+empty('Cuenta familiar','No hay ningún alumno vinculado a esta cuenta. Contacta con el centro.')+'</div>';
 const week=monday(),d=weeklyData(s,st.id,week),today=localDay();
 const upcoming=s.lessons.filter(l=>belongs(s,l,st.id)&&l.start.slice(0,10)>=today&&!l.attendance&&new Date(l.end).getTime()>=Date.now()).sort((a,b)=>a.start.localeCompare(b.start)).slice(0,6);
 const pending=s.assignments.filter(a=>belongs(s,a,st.id)&&!s.submissions.some(x=>x.assignmentId===a.id&&x.studentId===st.id)).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
 const reports=(s.reports||[]).filter(r=>r.studentId===st.id).sort((a,b)=>b.week.localeCompare(a.week)||b.publishedAt.localeCompare(a.publishedAt));
 const attention=alerts(s);
 return '<div class="ua10-page ua10-family-home">'+heading('ESPACIO FAMILIAR','El aprendizaje de '+st.name.split(' ')[0],st.level+' · '+s.session.workspaceName)+
 '<div class="ua10-stats">'+stat(d.completed,'Clases asistidas','Esta semana')+stat(d.absences,'Ausencias','Registradas esta semana')+stat(d.delivered+' / '+d.tasks.length,'Tareas entregadas','Con plazo esta semana')+'</div>'+
 '<div class="ua10-two"><section class="surface ua10-panel"><h2>Seguimiento de su profesor</h2><p class="muted">Resúmenes revisados y publicados por el centro.</p>'+
 (reports.map(r=>'<article class="ua10-report-card"><small>Semana del '+h(eDate(r.week))+'</small><p class="ua10-report-text">'+h(r.text)+'</p></article>').join('')||empty('Todavía no hay resúmenes','Aquí aparecerán los mensajes semanales cuando el profesor los publique.'))+'</section><div class="ua10-stack"><section class="surface ua10-panel"><h2>Próximas clases</h2>'+
 (upcoming.map(l=>'<div class="ua10-list-row"><div><strong>'+h(l.subject)+'</strong><small>'+h(eDate(l.start,true))+' · '+h(eTime(l.start))+'</small></div></div>').join('')||empty('Sin clases próximas','Contacta con el centro si necesitas consultar un horario.'))+
 '</section><section class="surface ua10-panel"><h2>Tareas pendientes</h2>'+
 (pending.map(a=>'<div class="ua10-list-row"><div><strong>'+h(a.title)+'</strong><small>Entrega '+h(eDate(a.dueDate))+'</small></div>'+pill(a.dueDate<today?'Vencida':'Pendiente',a.dueDate<today?'rose':'neutral')+'</div>').join('')||empty('Todo al día','No hay tareas pendientes.'))+'</section></div></div>'+
 (attention.changes.length?'<section class="surface ua10-panel"><h2>Últimos avisos de asistencia</h2>'+attention.changes.map(l=>'<div class="ua10-list-row"><strong>'+h(eDate(l.start))+' · '+h(l.subject)+'</strong>'+pill(l.attendance==='cancelada'?'Cancelada':'Ausencia','rose')+'</div>').join('')+'</section>':'')+'</div>';
}
const euros=(c:number)=>(c/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
export function feesPage(s:Snapshot,qs:URLSearchParams){
 const raw=qs.get('mes')||localDay().slice(0,7),month=/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)?raw:localDay().slice(0,7);
 const monthMove=(n:number)=>{const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+n);return localDay(d).slice(0,7)};
 const rows=(s.fees||[]).filter(f=>f.month===month&&s.students.some(st=>st.id===f.studentId)),paid=rows.filter(f=>f.paid),pending=rows.filter(f=>!f.paid);
 return '<div class="ua10-page ua10-fees">'+heading('ORGANIZACIÓN DEL CENTRO','Mensualidades','Registro manual de cuotas de clases. No realiza cobros, emite facturas ni accede a cuentas bancarias.')+
 '<div class="ua10-stats">'+stat(euros(paid.reduce((sum,f)=>sum+f.amountCents,0)),'Registrado como pagado')+stat(euros(pending.reduce((sum,f)=>sum+f.amountCents,0)),'Pendiente')+stat(s.students.length-rows.length,'Sin configurar')+'</div>'+
 '<section class="surface ua10-panel"><div class="ua10-date-nav">'+link('‹ Anterior','/mensualidades?mes='+monthMove(-1))+'<strong>'+h(new Date(month+'-01T12:00:00').toLocaleDateString('es-ES',{month:'long',year:'numeric'}))+'</strong>'+link('Siguiente ›','/mensualidades?mes='+monthMove(1))+'</div>'+
 (s.students.map(st=>{const f=rows.find(x=>x.studentId===st.id);return '<div class="ua10-list-row"><div><strong>'+h(st.name)+'</strong><small>'+h(st.level)+'</small></div><div class="ua10-fee-amount">'+(f?'<strong>'+h(euros(f.amountCents))+'</strong>'+pill(f.paid?'Pagada':'Pendiente',f.paid?'green':'rose'):pill('Sin registrar','neutral'))+'</div>'+'<div class="ua10-actions">'+button(f?'Editar registro':'Registrar cuota','edit-fee',st.id,!!f&&!f.paid)+(f&&!f.paid?button('Copiar aviso','copy-fee-reminder',f.id):'')+'</div></div>'}).join('')||empty('Sin alumnos','Añade primero los alumnos.'))+'</section></div>';
}
export function bankPage(s:Snapshot,qs:URLSearchParams){
 const search=(qs.get('q')||'').trim().toLocaleLowerCase('es-ES'),match=(text:string)=>!search||text.toLocaleLowerCase('es-ES').includes(search);
 const level=(r:{groupId?:string;studentId?:string})=>s.groups.find(g=>g.id===r.groupId)?.level||s.students.find(st=>st.id===r.studentId)?.level||'';
 const assignments=s.assignments.filter(a=>match(a.title+' '+(a.subject||'')+' '+(s.groups.find(g=>g.id===a.groupId)?.subject||'')+' '+level(a)));
 const materials=s.materials.filter(m=>match(m.title+' '+(m.subject||'')+' '+(s.groups.find(g=>g.id===m.groupId)?.subject||'')+' '+level(m)));
 const filter='<form data-form="bank-filter" class="ua10-search"><input type="search" name="q" placeholder="Buscar por curso, materia o título…" value="'+h(qs.get('q')||'')+'" aria-label="Buscar recursos"><button type="submit" class="btn btn-outline btn-small">Buscar</button></form>';
 return '<div class="ua10-page ua10-bank">'+heading('TUS RECURSOS','Banco de ejercicios','Reutiliza lo que ya has preparado. Comparte una tarea, ficha o enlace con varios destinatarios sin volver a subirlo.')+filter+
 '<div class="ua10-two"><section class="surface ua10-panel"><h2>Ejercicios y tareas</h2>'+
 (assignments.map(a=>'<div class="ua10-list-row"><div><strong>'+h(a.title)+'</strong><small>'+h(a.subject||s.groups.find(g=>g.id===a.groupId)?.subject||'Actividad')+(level(a)?' · '+h(level(a)):'')+'</small></div>'+button('Asignar','share-resource','assignment:'+a.id,true)+'</div>').join('')||empty('No hay ejercicios','Crea una actividad en la ficha de un alumno o un grupo.'))+
 '</section><section class="surface ua10-panel"><h2>Materiales y fichas</h2>'+
 (materials.map(m=>'<div class="ua10-list-row"><div><strong>'+h(m.title)+'</strong><small>'+h(m.subject||s.groups.find(g=>g.id===m.groupId)?.subject||m.kind)+(level(m)?' · '+h(level(m)):'')+'</small></div><div class="ua10-actions">'+button('Ver','material',m.id)+button('Compartir','share-resource','material:'+m.id,true)+'</div></div>').join('')||empty('No hay materiales','Añade materiales desde un alumno o grupo.'))+
 '</section></div><p class="muted">Revisa siempre que el contenido que reutilizas no incluya información personal de otro alumno.</p></div>';
}
export function alertsPage(s:Snapshot){
 const a=alerts(s);
 const row=(l:Lesson)=>'<div class="ua10-list-row"><div><strong>'+h(lessonLabel(s,l))+'</strong><small>'+h(l.subject)+' · '+h(eDate(l.start))+' '+h(eTime(l.start))+'</small></div>'+link('Ver día','/tarde?dia='+l.start.slice(0,10))+'</div>';
 return '<div class="ua10-page ua10-alerts">'+heading('ORGANIZACIÓN AUTOMÁTICA','Recordatorios','Se actualizan al abrir tu espacio. No se envían correos ni mensajes externos desde esta pantalla.')+
 '<div class="ua10-stats">'+stat(a.upcoming.length,'Clases hoy y mañana')+stat(a.pending.length,'Entregas pendientes de plazo')+stat(a.changes.length,'Ausencias o cancelaciones')+'</div>'+
 '<div class="ua10-two"><section class="surface ua10-panel"><h2>Clases próximas</h2>'+(a.upcoming.map(row).join('')||empty('Sin avisos','No hay clases próximas pendientes de registro.'))+'</section><section class="surface ua10-panel"><h2>Deberes sin entregar</h2>'+(a.pending.map(x=>'<div class="ua10-list-row"><div><strong>'+h(x.student.name)+'</strong><small>'+h(x.task.title)+' · '+h(eDate(x.task.dueDate))+'</small></div>'+link('Ver tarea','/actividades/'+x.task.id)+'</div>').join('')||empty('Todo al día','No hay entregas con plazo vencido o de hoy.'))+'</section></div>'+
 '<section class="surface ua10-panel"><h2>Ausencias y cancelaciones recientes</h2>'+(a.changes.map(row).join('')||empty('Sin incidencias','No hay cambios registrados en los últimos siete días.'))+'</section></div>';
}
