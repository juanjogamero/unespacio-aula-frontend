import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('La compilación incluye y carga la última capa de diseño',()=>{
 const html=read('../dist/index.html');
 assert.match(html,/\/assets\/css\/studio.css/);
 assert.match(html,/\/assets\/css\/refined.css/);
 assert.ok(html.indexOf('studio.css')<html.indexOf('refined.css'));
 const css=read('../dist/assets/css/refined.css');
 for(const sel of ['.work-class-top','.work-topic-workspace','.study-task-list','.work-calendar','.course-hero']) assert.ok(css.includes(sel),sel);
});
test('La publicación versiona los recursos en Pages evitando estilos desactualizados',()=>{
 const pages=read('../scripts/build-pages.mjs');
 assert.match(pages,/ua-release/);
 assert.match(pages,/\\?v=/);
 const app=read('../src/ui/app.ts');
 assert.match(app,/Versión 0\.11\.4/);
});

test('El sistema de producto se carga después de las capas antiguas y no usa fuentes de terceros',()=>{
 const html=read('../dist/index.html'),css=read('../dist/assets/css/product.css');
 assert.ok(html.indexOf('product.css')>html.indexOf('refined.css'));
 for(const sel of ['.ua-product-shell','.ua-week-strip','.ua-directory-row','.ua-kpi-bar','.ua-access-panel','.ua-form-error'])assert.ok(css.includes(sel),sel);
 assert.doesNotMatch(read('../dist/assets/css/design.css'),/fonts\.googleapis\.com/);
 assert.doesNotMatch(html,/data-environment="development"/);
});
test('Navegación y errores de formularios están integrados en la aplicación real',()=>{
 const app=read('../src/ui/app.ts');
 assert.match(app,/aria-current="page"/);assert.match(app,/aria-controls="primary-sidebar"/);
 assert.match(app,/ua-form-error/);assert.match(app,/errorEl\.textContent=message/);
 assert.match(app,/id="modal-title">\$\{h\(title\)\}/);
});

test('La identidad educativa vuelve a usar cuatro acentos de color',()=>{
 const css=read('../dist/assets/css/product.css');
 for(const c of ['--aula-blue:', '--aula-violet:', '--aula-teal:', '--aula-rose:', 'data-matter'])assert.ok(css.includes(c),c);
});

test('Se recuperan la marca y el acceso originales sin revertir la navegación segura',()=>{
 const app=read('../src/ui/app.ts'),css=read('../dist/assets/css/product.css'),favicon=read('../public/favicon.svg');
 assert.match(app,/<span class="brand-symbol" aria-hidden="true"><i><\/i><i><\/i><i><\/i><\/span>/);
 assert.match(app,/Cada clase,<br>en su lugar/);
 assert.match(favicon,/#ee92b2/);
 assert.match(css,/\.ua-product-shell \.sidebar\{background:#142d4c/);
 assert.match(app,/data-action="toggle-password"/);
 assert.match(app,/Entorno de pruebas/);
});

test('Primeros pasos y ayuda son accesibles desde los cinco perfiles',()=>{
 const app=read('../src/ui/app.ts'),guide=read('../src/ui/guide.ts'),views=read('../src/ui/views.ts');
 assert.match(app,/href="#\/ayuda"/);assert.match(app,/dismiss-welcome/);assert.match(app,/reset-welcome/);
 assert.match(views,/if\(p==='ayuda'\)return helpPage\(s\)/);
 assert.match(guide,/role==='private-teacher'/);assert.match(guide,/role==='academy-admin'/);assert.match(guide,/role==='academy-teacher'/);assert.match(guide,/role==='student'/);
 assert.match(guide,/Mi familia/);assert.match(views,/Añadir material/);assert.match(views,/Crear tarea/);
});
