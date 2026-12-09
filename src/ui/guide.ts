import type {Snapshot,Role} from '../core/types.js';
import {h} from './helpers.js';
import {icon} from './icons.js';
type Step={title:string;description:string;url?:string;action?:string;label:string;done?:boolean};
const link=(step:Step)=>step.action?'<button type="button" class="btn btn-outline btn-small" data-action="'+h(step.action)+'">'+h(step.label)+' '+icon('arrow',15)+'</button>':'<a class="btn btn-outline btn-small" href="#'+h(step.url||'/inicio')+'">'+h(step.label)+' '+icon('arrow',15)+'</a>';
export function firstSteps(s:Snapshot):Step[]{
 const role=s.session.role;
 if(role==='private-teacher')return [
  {title:'Añade tus alumnos',description:'Una ficha por niño, con todas sus materias. No necesitas crear grupos.',url:'/alumnos',label:'Ver alumnos',done:s.students.length>0},
  {title:'Organiza tus clases',description:'En Mi tarde puedes programar uno o varios alumnos a la misma hora, cada uno con su materia.',url:'/tarde',label:'Abrir Mi tarde',done:s.lessons.length>0},
  {title:'Registra lo aprendido',description:'Al terminar una clase, indica la asistencia, lo trabajado, el objetivo siguiente y los deberes si los hay.',url:'/tarde',label:'Ver mis clases',done:s.lessons.some(l=>l.attendance==='realizada')},
  {title:'Comparte la evolución',description:'En Familias encontrarás un resumen semanal preparado con los datos registrados. Revísalo antes de publicarlo.',url:'/familias',label:'Ir a Familias',done:!!s.reports?.length}
 ];
 if(role==='academy-admin')return [
  {title:'Añade alumnos',description:'Crea las fichas del centro una sola vez; podrás matricularlas en los grupos.',url:'/alumnos',label:'Gestionar alumnos',done:s.students.length>0},
  {title:'Invita a tus profesores',description:'Genera un enlace privado para que cada docente active su cuenta. En pruebas no se crean cuentas reales.',url:'/inicio',label:'Panel del centro',done:!!s.teachers?.length},
  {title:'Crea los grupos',description:'Elige nivel, asignatura, docente y alumnos. Puedes modificar su composición después.',url:'/clases',label:'Ver grupos',done:s.groups.length>0},
  {title:'Organiza las sesiones',description:'Consulta las clases del centro, la asistencia y las entregas pendientes.',url:'/tarde',label:'Ver jornada',done:s.lessons.length>0}
 ];
 if(role==='academy-teacher')return [
  {title:'Abre tus grupos',description:'El centro te asigna los grupos y alumnos. Si aún no tienes ninguno, contacta con administración.',url:'/clases',label:'Mis clases',done:s.groups.length>0},
  {title:'Organiza el contenido',description:'Dentro del grupo, crea un tema y añade materiales o tareas para todos sus alumnos.',url:'/clases',label:'Ver contenidos',done:s.topics.length>0},
  {title:'Prepara y termina las clases',description:'En Mi tarde consulta el horario, prepara los objetivos y registra asistencia, seguimiento y deberes.',url:'/tarde',label:'Abrir Mi tarde',done:s.lessons.some(l=>l.attendance==='realizada')},
  {title:'Revisa las tareas',description:'Entra en Entregas para leer las respuestas, calificarlas y devolver comentarios.',url:'/entregas',label:'Ver entregas'}
 ];
 if(role==='student')return [
  {title:'Mira qué tienes que hacer',description:'En Mis tareas aparecen los ejercicios pendientes y los ya entregados. Abre uno para leer las instrucciones.',url:'/tareas',label:'Mis tareas'},
  {title:'Estudia tus materias',description:'Aquí están los materiales, enlaces y explicaciones que comparte tu profesor.',url:'/materias',label:'Mis materias'},
  {title:'Consulta tus clases',description:'En la agenda verás las próximas sesiones y fechas de entrega.',url:'/agenda',label:'Mi agenda'}
 ];
 return [
  {title:'Consulta la semana',description:'En Mi familia puedes ver las clases asistidas, las ausencias y las tareas entregadas del alumno vinculado.',url:'/inicio',label:'Mi familia'},
  {title:'Lee los resúmenes',description:'El profesor revisa y publica sus observaciones. Cuando estén disponibles, aparecerán en tu espacio familiar.',url:'/inicio',label:'Ver seguimiento'},
  {title:'Revisa las próximas clases',description:'Consulta los horarios y deberes pendientes desde esa misma pantalla. Si hay dudas, contacta con el centro por su canal habitual.',url:'/inicio',label:'Consultar horarios'}
 ];
}
const intro:Record<Role,string>={
 'private-teacher':'Empieza con tus alumnos y deja que Aula te ayude a organizar cada tarde.',
 'academy-admin':'Configura tu centro y organiza el trabajo de tus profesores.',
 'academy-teacher':'Encuentra tus clases, prepara las sesiones y revisa el trabajo del alumnado.',
 student:'Encuentra tus tareas, materiales y próximas clases en un solo sitio.',
 family:'Consulta el aprendizaje de tu hijo o hija sin tener que buscar información en distintos lugares.'
};
function stepsHtml(s:Snapshot,onlyNext=false){
 const steps=firstSteps(s),next=steps.findIndex(st=>!st.done);
 return steps.map((st,i)=>({st,i})).filter(({i})=>!onlyNext||i===(next<0?steps.length-1:next)).map(({st,i})=>'<article class="ua-guide-step"><span class="ua-guide-number '+(st.done?'is-done':'')+'">'+(st.done?icon('check',18):i+1)+'</span><div><h3>'+h(st.title)+'</h3><p>'+h(st.description)+'</p>'+(st.done?'<small class="ua-guide-complete">Ya hay datos registrados</small>':'')+'</div>'+link(st)+'</article>').join('');
}
const key=(s:Snapshot)=>'unespacio.ui.firstSteps.v1.'+s.session.role;
let hiddenInSession=new Set<Role>();
export function dismissWelcome(s:Snapshot){hiddenInSession.add(s.session.role);try{localStorage.setItem(key(s),'1')}catch{/* la preferencia de esta sesión sigue funcionando */}}
export function resetWelcome(s:Snapshot){hiddenInSession.delete(s.session.role);try{localStorage.removeItem(key(s))}catch{/* almacenamiento opcional */}}
export function welcome(s:Snapshot,route:string):string{
 const home=s.session.role==='private-teacher'?'/tarde':'/inicio';
 if(route!==home||hiddenInSession.has(s.session.role))return '';
 try{if(localStorage.getItem(key(s))==='1')return ''}catch{/* no impedir el acceso */}
 return '<section class="ua-welcome" aria-labelledby="ua-welcome-title"><div class="ua-welcome-head"><span class="ua-welcome-icon">'+icon('spark',22)+'</span><div><h2 id="ua-welcome-title">¿Empezamos?</h2><p>'+h(intro[s.session.role])+'</p></div><button type="button" class="btn btn-icon" data-action="dismiss-welcome" aria-label="Ocultar primeros pasos">'+icon('x',19)+'</button></div><div class="ua-welcome-steps ua-next-step">'+stepsHtml(s,true)+'</div><div class="ua-welcome-foot"><a href="#/ayuda">Ver todos los primeros pasos '+icon('right',15)+'</a><button type="button" class="btn btn-outline btn-small" data-action="dismiss-welcome">Ya conozco Aula</button></div></section>';
}
export function helpPage(s:Snapshot){
 const teacher=s.session.role==='private-teacher'||s.session.role==='academy-teacher'||s.session.role==='academy-admin';
 const faq=teacher?[
 ['¿Qué diferencia hay entre preparar y terminar una clase?','Preparar permite anotar los objetivos de una sesión y ajustar su horario. Terminar clase registra la asistencia, lo trabajado, el objetivo siguiente y los deberes opcionales. Si existe una siguiente sesión compatible, se traslada el objetivo a su preparación.'],
 ['¿Cómo comparto una tarea o material?',s.session.role==='private-teacher'?'Abre Mis alumnos, elige una ficha y una materia. Pulsa Añadir material o Crear tarea. Puedes reutilizar contenido existente desde el Banco de ejercicios.':'Abre un grupo, crea o elige un tema en Temas y contenidos y añade el material o la tarea. Los contenidos se comparten con el alumnado del grupo.'],
 ['¿Qué ven las familias?','La cuenta familiar autorizada consulta información de su alumno: asistencia, próximas clases, tareas pendientes y resúmenes que el profesor ha revisado y publicado. No ve las notas internas ni la información de otros alumnos.'],
 ['¿Se mandan avisos automáticamente?','Los recordatorios se calculan y aparecen dentro de Aula. En esta versión no se envían correos ni mensajes de WhatsApp automáticamente. Las invitaciones reales se generan como enlaces privados en el servidor.'],
 ...(s.session.role==='academy-admin'||s.session.role==='private-teacher'?[['¿Cómo funcionan las mensualidades?','Anota el importe del mes y marca si está pagado. Puedes copiar un aviso para compartirlo tú. Aula no cobra dinero ni emite facturas.']]:[])
 ]:s.session.role==='student'?[
 ['¿Cómo entrego una tarea?','Abre Mis tareas, elige una actividad y lee las instrucciones. Escribe la respuesta o adjunta un archivo permitido y pulsa Entregar tarea.'],
 ['¿Dónde veo la corrección?','Vuelve a abrir la actividad entregada. Cuando el profesor la revise, verás su calificación y comentario.'],
 ['¿Dónde están los apuntes?','En Mis materias encontrarás las explicaciones, documentos y enlaces compartidos por el profesor.']
 ]:[
 ['¿Puedo cambiar los datos de las clases?','Tu acceso es de consulta. Si un horario o una asistencia no es correcto, avisa al profesor o al centro.'],
 ['¿Cuándo aparecen los resúmenes?','Cuando el profesor haya revisado y publicado el resumen semanal. No se publican notas internas automáticamente.'],
 ['¿Cómo contacto con el centro?','Utiliza el canal de contacto habitual que te haya indicado tu profesor o academia. Aula no incluye un chat directo con las familias en esta versión.']
 ];
 return '<div class="ua10-page ua-guide-page"><header class="ua10-head"><div><span class="work-overline">APRENDE A USAR AULA</span><h1>Ayuda y primeros pasos</h1><p>'+h(intro[s.session.role])+'</p></div><button class="btn btn-outline" type="button" data-action="reset-welcome">'+icon('rotate',17)+' Volver a mostrar primeros pasos</button></header><section class="surface ua10-panel"><h2>Empieza por aquí</h2><div class="ua-welcome-steps">'+stepsHtml(s)+'</div></section><section class="surface ua10-panel ua-guide-faq"><h2>Preguntas frecuentes</h2>'+faq.map(([q,a])=>'<details><summary>'+h(q)+'</summary><p>'+h(a)+'</p></details>').join('')+'</section></div>';
}
export function contextualHelp(s:Snapshot,route:string):string{
 const p=route.split('/').filter(Boolean)[0]||'inicio';
 const teacher=!['family','student'].includes(s.session.role);
 const tips:Record<string,string>={
 tarde:'Selecciona el día. Usa Preparar clase antes de empezar y Terminar clase al acabar. Si atiendes varios niños a la vez, programa un bloque de refuerzo.',
 alumnos:s.session.role==='private-teacher'?'Abre una ficha para ver todas las materias de un alumno. Selecciona la materia antes de añadir sus materiales o tareas.':'Añade alumnos aquí y asígnalos a los grupos desde Editar grupo.',
 clases:'Entra en un grupo. Temas y contenidos es para materiales y tareas; Clases y sesiones es para horarios y asistencia.',
 agenda:teacher?'Selecciona una fecha para ver sus clases y plazos de entrega. Los horarios se crean en la ficha del alumno o grupo, o desde Mi tarde.':'Selecciona una fecha para ver tus clases y plazos de entrega.',
 entregas:'Abre una actividad para ver quién la ha entregado. Pulsa Revisar para añadir una nota y un comentario.',
 familias:'Elige la semana y pulsa Preparar resumen. Aula reúne los datos registrados. Revisa el borrador y publícalo cuando esté listo.',
 biblioteca:'Busca materiales por título, curso o materia. Selecciona los destinatarios antes de compartir; revisa que el recurso no tenga datos personales.',
 mensualidades:'Elige el mes y registra la cuota de cada alumno. Marca si está pagada. Copiar aviso no envía ningún mensaje.',
 recordatorios:'Consulta las clases próximas, las tareas vencidas y las incidencias. Son avisos internos, no mensajes enviados.',
 tareas:'Abre una tarea, lee las instrucciones y entrega tu respuesta. Las correcciones aparecerán en la misma actividad.',
 materias:'Elige una materia para ver los contenidos y ejercicios compartidos.',
 actividades:teacher?'Consulta las entregas y usa Revisar para corregirlas. Puedes reutilizar la tarea.':'Lee las instrucciones. Escribe la respuesta o adjunta un archivo y pulsa Entregar tarea.'
 };
 if(!tips[p]||p==='inicio'||p==='ayuda'||(s.session.role==='family'))return '';
 return '<details class="ua-context-help"><summary>'+icon('info',16)+' ¿Cómo funciona esta pantalla?</summary><p>'+h(tips[p])+' <a href="#/ayuda">Más ayuda</a></p></details>';
}
