// Genera una demo ESTÁTICA (solo maqueta con datos ficticios) para GitHub Pages. No es la aplicación real.
import {mkdirSync, writeFileSync, cpSync, rmSync, readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import * as v from '../src/views/pages.ts';
import type {Session} from '../src/services.ts';

const BASE = process.env.DEMO_BASE ?? '/unespacio-aula-frontend';
const OUT = '_site';
rmSync(OUT, {recursive: true, force: true});
const T = 'demo-token';
const mk = (role: Session['role'], kind: Session['kind'], name: string, ws: string, studentId: string | null = null): Session =>
  ({userId: 'u', workspaceId: 'w', kind, role, studentId, csrf: T, name, email: 'demo@ejemplo.es', workspaceName: ws, spaces: []});
const prof = mk('private_teacher', 'private', 'Marta Gómez', 'Refuerzo con Marta');
const adm = mk('academy_admin', 'academy', 'Laura Ríos', 'Academia Sol');
const fam = mk('family', 'academy', 'Ana Pérez', 'Academia Sol', 'a1');
const S = (id: string, full_name: string, level: string) => ({id, full_name, level, archived_at: null});
const alumnos = [S('a1', 'Lucía Pérez', '2.º ESO'), S('a2', 'Pablo Sanz', '5.º Primaria'), S('a3', 'Nuria Vidal', '1.º ESO')];
const members = [
  {id: 'm1', user_id: 'u', name: 'Marta Gómez', email: 'demo@ejemplo.es', role: 'private_teacher' as const, student_name: null},
  {id: 'm2', user_id: 'x', name: 'Ana Pérez', email: 'ana@ejemplo.es', role: 'family' as const, student_name: 'Lucía Pérez'}];
const invs = [{id: 'i1', email: 'pablo.familia@ejemplo.es', role: 'family' as const, student_name: 'Pablo Sanz', expires_at: new Date(Date.now() + 5 * 864e5).toISOString(), accepted_at: null, revoked_at: null}];

const pages: Record<string, string> = {
  '/': v.landing(),
  '/registro': v.signupPage(T),
  '/entrar': v.loginPage(T),
  '/recuperar': v.recoverPage(T),
  '/privacidad': v.privacyPage(null),
  '/invitacion/demo': v.invitePage({workspaceName: 'Refuerzo con Marta', role: 'family', email: 'ana@ejemplo.es', studentName: 'Lucía Pérez', userExists: false}, T, 'demo', null),
  '/app': v.home(prof, {students: 3, members: 2, invitations: 1, recent: alumnos}),
  '/app/alumnos': v.students(prof, alumnos, ''),
  '/app/alumnos/nuevo': v.studentForm(prof, T),
  '/app/alumnos/a1': v.studentDetail(prof, alumnos[0]!, T, [members[1]!], 'Invitación enviada.'),
  '/app/alumnos/a1/editar': v.studentForm(prof, T, alumnos[0]),
  '/app/personas': v.people(prof, T, members, invs),
  '/app/cuenta': v.account(prof, T),
  '/demo/academia': v.home(adm, {students: 12, members: 5, invitations: 2, recent: alumnos}),
  '/demo/familia': v.home(fam, {students: 0, members: 0, invitations: 0, studentName: 'Lucía Pérez'}),
};
const banner = `<div style="position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:60;background:#111827;color:#fff;padding:.45rem 1rem;border-radius:99px;box-shadow:0 4px 16px rgba(0,0,0,.2);font:600 .82rem system-ui;max-width:92vw;text-align:center">DEMOSTRACIÓN estática con datos ficticios · no guarda nada · <a style="color:#bcd0ff" href="${BASE}/demo/">ver otros perfiles</a></div>`;
const index = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Demo · Unespacio Aula</title><link rel="stylesheet" href="${BASE}/static/app.css"></head><body><div class="guest"><header class="guest-bar"><a class="brand" href="${BASE}/"><span class="word">Unespacio <b>Aula</b></span></a></header><main class="guest-main"><div class="guest-box"><h1>Demostración</h1><p class="lead">Maqueta estática con datos ficticios. Elige un perfil para recorrerla.</p><ul class="profiles"><li><a href="${BASE}/app/"><span><b>Profesor particular</b><small>Alumnos, fichas y accesos</small></span></a></li><li><a href="${BASE}/demo/academia/"><span><b>Administrador de academia</b><small>Equipo y accesos</small></span></a></li><li><a href="${BASE}/demo/familia/"><span><b>Familiar</b><small>Vista de una familia</small></span></a></li></ul></div></main></div></body></html>`;
for (const [path, htmlText] of Object.entries(pages)) {
  const out = htmlText
    .replace(/(href|src|action)="\/(?!\/)([^"]*)"/g, (_m, a, p) => `${a}="${BASE}/${p.startsWith('static/') ? p : p.replace(/\?.*$/, '')}${p.startsWith('static/') || p === '' || p.endsWith('/') ? '' : '/'}"`)
    .replace(/<body([^>]*)>/, `<body$1>${banner}`)
    .replace('<meta name="robots" content="noindex">', '<meta name="robots" content="noindex">')
    .replace('</body>', '<script src="' + BASE + '/static/demo.js"></script></body>');
  const f = join(OUT, path === '/' ? '' : path, 'index.html');
  mkdirSync(dirname(f), {recursive: true});
  writeFileSync(f, out);
}
mkdirSync(join(OUT, 'demo'), {recursive: true});
writeFileSync(join(OUT, 'demo', 'index.html'), index);
cpSync('public', join(OUT, 'static'), {recursive: true});
const css = join(OUT, 'static', 'app.css');
writeFileSync(css, readFileSync(css, 'utf8').replaceAll('url(/static/', `url(${BASE}/static/`));
writeFileSync(join(OUT, 'static', 'demo.js'), `document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();alert('Esto es solo una demostración: no se guarda nada.')},true);`);
writeFileSync(join(OUT, '404.html'), '<p style="font:1rem system-ui;padding:2rem">Esta pantalla no está en la demo. <a href="' + BASE + '/">Volver</a></p>');
console.log('Demo generada en', OUT, Object.keys(pages).length, 'páginas');
