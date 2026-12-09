import test from 'node:test';
import assert from 'node:assert/strict';
import {weeklyData,reportDraft,attendanceFor,pendingTasks,monday,shiftDay} from '../dist/assets/js/core/followup.js';
import {pageView} from '../dist/assets/js/ui/views.js';
const snapshot={session:{role:'private-teacher',userId:'t1',name:'Profesora',workspaceId:'w1',workspaceName:'Aula',initials:'PR'},students:[{id:'a',name:'Lucía',initials:'L',level:'Primaria',subjects:['Matemáticas']},{id:'b',name:'Pablo',initials:'P',level:'ESO',subjects:['Inglés']}],groups:[],topics:[],materials:[],assignments:[{id:'t',studentId:'a',title:'Practicar',subject:'Matemáticas',dueDate:'2026-12-10',instructions:'Ejercicios'}],submissions:[],lessons:[{id:'l',studentId:'a',subject:'Matemáticas',start:'2026-12-09T16:00',end:'2026-12-09T17:00',attendance:'realizada',summary:'Divisiones',nextStep:'Problemas'},{id:'l2',studentId:'b',subject:'Inglés',start:'2026-12-09T16:00',end:'2026-12-09T17:00',summary:'Información de otro alumno'}],notices:[],reports:[],fees:[{id:'f',studentId:'a',month:'2026-12',paid:false,amountCents:5500}]};
test('Resumen individual semanal no incluye notas de otro alumno',()=>{
 assert.equal(monday('2026-12-09'),'2026-12-07');
 const d=weeklyData(snapshot,'a','2026-12-07');assert.equal(d.completed,1);assert.equal(d.tasks.length,1);
 const r=reportDraft(snapshot,'a','2026-12-07');assert.match(r,/Divisiones/);assert.doesNotMatch(r,/otro alumno/);assert.match(r,/Problemas/);
 assert.equal(pendingTasks(snapshot,'a','2026-12-10').length,1);
});
test('Mi tarde muestra alumnos con diferentes materias en el mismo bloque',()=>{
 const html=pageView(snapshot,'/tarde',new URLSearchParams('dia=2026-12-09'));
 assert.match(html,/ua10-afternoon/);assert.match(html,/Lucía/);assert.match(html,/Pablo/);assert.match(html,/16:00 – 17:00/);
 assert.match(html,/data-action="study-block"/);
});
test('Familia no tiene rutas de administración ni recursos de terceros',()=>{
 const family={...snapshot,session:{...snapshot.session,role:'family',userId:'a'},students:[snapshot.students[0]],lessons:[snapshot.lessons[0]],assignments:[snapshot.assignments[0]],reports:[{id:'r',studentId:'a',week:'2026-12-07',text:'Resumen revisado',publishedAt:'2026-12-10T12:00:00',authorId:'t1'}],fees:[]};
 const html=pageView(family,'/inicio',new URLSearchParams());assert.match(html,/Resumen revisado/);assert.doesNotMatch(html,/Pablo|Mensualidades|edit-fee/);
 for(const p of ['/mensualidades','/tarde','/familias','/biblioteca','/actividades/t'])assert.match(pageView(family,p,new URLSearchParams()),/No encontramos esta página/);
});
test('Mensualidades solo para responsables',()=>{
 assert.match(pageView(snapshot,'/mensualidades',new URLSearchParams('mes=2026-12')),/55,00/);
 assert.match(pageView({...snapshot,session:{...snapshot.session,role:'academy-teacher'}},'/mensualidades',new URLSearchParams()),/No encontramos esta página/);
});
test('Notas de grupo no se copian al resumen familiar y la asistencia es individual',()=>{
 const g={id:'g',name:'Grupo',studentIds:['a','b'],subject:'Refuerzo'};
 const l={id:'lg',groupId:'g',subject:'Refuerzo',start:'2026-12-10T16:00',end:'2026-12-10T17:00',attendance:'realizada',attendedStudentIds:['a'],summary:'Nota sobre todos'};
 assert.equal(attendanceFor(l,'b'),'ausente');assert.equal(attendanceFor(l,'a'),'presente');
 const r=reportDraft({...snapshot,groups:[g],lessons:[l]},'a','2026-12-07');
 assert.doesNotMatch(r,/Nota sobre todos/);assert.match(r,/1 clases asistidas/);
});
