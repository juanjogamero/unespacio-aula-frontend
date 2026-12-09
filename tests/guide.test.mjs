import test from 'node:test';
import assert from 'node:assert/strict';
import {firstSteps,welcome,dismissWelcome,resetWelcome,contextualHelp} from '../dist/assets/js/ui/guide.js';
import {pageView} from '../dist/assets/js/ui/views.js';
const base={session:{role:'private-teacher',userId:'t',workspaceId:'w',workspaceName:'Aula',name:'Docente',initials:'D'},students:[],teachers:[],groups:[],topics:[],materials:[],assignments:[],submissions:[],lessons:[],notices:[],reports:[],fees:[]};
test('Un profesor sin alumnos tiene una acción para empezar, no un formulario sin destinatarios',()=>{
 const html=pageView(base,'/tarde',new URLSearchParams());
 assert.match(html,/Añadir primer alumno/);assert.match(html,/data-action="new-student"/);assert.doesNotMatch(html,/data-action="study-block"/);
 assert.equal(firstSteps(base)[0].url,'/alumnos');
});
test('La bienvenida muestra un paso y se puede ocultar y recuperar',()=>{
 const html=welcome(base,'/tarde');
 assert.match(html,/Añade tus alumnos/);assert.doesNotMatch(html,/Registra lo aprendido/);
 dismissWelcome(base);assert.equal(welcome(base,'/tarde'),'');
 resetWelcome(base);assert.match(welcome(base,'/tarde'),/¿Empezamos/);
 assert.equal(welcome(base,'/familias'),'');
});
test('Cada perfil recibe solo instrucciones y destinos adecuados a su función',()=>{
 for(const role of ['private-teacher','academy-admin','academy-teacher','student','family']){
  const s={...base,session:{...base.session,role}};
  const html=pageView(s,'/ayuda',new URLSearchParams());
  assert.match(html,/Ayuda y primeros pasos/);
  assert.ok(firstSteps(s).length>=3);
  if(role==='family'){assert.doesNotMatch(html,/href="#\/(mensualidades|clases|entregas|tarde)"/);assert.match(html,/Tu acceso es de consulta/);}
  if(role==='student'){assert.doesNotMatch(html,/href="#\/(mensualidades|clases|entregas|tarde)"/);assert.doesNotMatch(contextualHelp(s,'/agenda'),/Mi tarde/);}
 }
});
test('El administrador puede crear grupos desde la pantalla indicada en la ayuda',()=>{
 const s={...base,session:{...base.session,role:'academy-admin'}};
 assert.match(pageView(s,'/clases',new URLSearchParams()),/data-action="new-group"/);
});
