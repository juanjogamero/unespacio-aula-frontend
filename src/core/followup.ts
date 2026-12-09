import type {Snapshot,Lesson,Assignment} from './types.js';
export function localDay(d=new Date()):string{
 const pad=(n:number)=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
}
export function shiftDay(day:string,days:number):string{
 const d=new Date(day+'T12:00:00');d.setDate(d.getDate()+days);return localDay(d);
}
export function monday(day=localDay()):string{
 const d=new Date(day+'T12:00:00');return shiftDay(day,-((d.getDay()+6)%7));
}
export function isDay(day:string):boolean{
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T12:00:00'))&&localDay(new Date(day+'T12:00:00'))===day;
}
export function belongs(s:Snapshot,x:{studentId?:string;groupId?:string},studentId:string):boolean{
 return x.studentId===studentId||!!x.groupId&&s.groups.some(g=>g.id===x.groupId&&g.studentIds.includes(studentId));
}
export function attendanceFor(l:Lesson,id:string):'presente'|'ausente'|'cancelada'|'sin registrar'{
 if(l.attendance==='cancelada')return 'cancelada';
 if(l.attendance==='ausencia')return 'ausente';
 if(l.attendance!=='realizada')return 'sin registrar';
 return l.groupId?(l.attendedStudentIds?.includes(id)?'presente':'ausente'):'presente';
}
export function weeklyData(s:Snapshot,id:string,week=monday()){
 const end=shiftDay(week,7);
 const lessons=s.lessons.filter(l=>belongs(s,l,id)&&l.start.slice(0,10)>=week&&l.start.slice(0,10)<end).sort((a,b)=>a.start.localeCompare(b.start));
 const completed=lessons.filter(l=>attendanceFor(l,id)==='presente').length;
 const absences=lessons.filter(l=>attendanceFor(l,id)==='ausente').length;
 const tasks=s.assignments.filter(a=>belongs(s,a,id)&&a.dueDate>=week&&a.dueDate<end);
 const delivered=tasks.filter(a=>s.submissions.some(x=>x.assignmentId===a.id&&x.studentId===id)).length;
 return {lessons,completed,absences,tasks,delivered};
}
export function reportDraft(s:Snapshot,id:string,week:string):string{
 const data=weeklyData(s,id,week);
 const lines=['Asistencia: '+data.completed+' clases asistidas, '+data.absences+' ausencias registradas.','Tareas con entrega esta semana: '+data.delivered+' de '+data.tasks.length+' entregadas.'];
 const individual=data.lessons.filter(l=>l.studentId===id&&l.attendance==='realizada'&&l.summary);
 if(individual.length)lines.push('Trabajado: '+individual.map(l=>l.subject+': '+l.summary).join('; '));
 // No copiar notas de grupo automáticamente: pueden incluir información de otros alumnos.
 const next=individual.filter(l=>l.nextStep).at(-1)?.nextStep;
 if(next)lines.push('Próximo objetivo: '+next);
 return lines.join('\n');
}
export function pendingTasks(s:Snapshot,id:string,day=localDay()):Assignment[]{
 return s.assignments.filter(a=>belongs(s,a,id)&&a.dueDate<=day&&!s.submissions.some(x=>x.assignmentId===a.id&&x.studentId===id));
}
export function lessonLabel(s:Snapshot,l:Lesson){
 return l.studentId?s.students.find(x=>x.id===l.studentId)?.name||'Alumno':s.groups.find(g=>g.id===l.groupId)?.name||'Grupo';
}
export function alerts(s:Snapshot,day=localDay()){
 const next=shiftDay(day,1),from=shiftDay(day,-7);
 const upcoming=s.lessons.filter(l=>l.start.slice(0,10)>=day&&l.start.slice(0,10)<=next&&!l.attendance&&new Date(l.end).getTime()>=Date.now());
 const changes=s.lessons.filter(l=>l.start.slice(0,10)>=from&&l.start.slice(0,10)<=next&&(l.attendance==='cancelada'||l.attendance==='ausencia'||l.attendance==='realizada'&&!!l.groupId&&s.students.some(st=>belongs(s,l,st.id)&&attendanceFor(l,st.id)==='ausente')));
 const pending=s.students.flatMap(st=>pendingTasks(s,st.id,day).map(a=>({student:st,task:a})));
 return {upcoming,changes,pending};
}
