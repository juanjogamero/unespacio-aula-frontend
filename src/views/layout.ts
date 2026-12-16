import {html, raw, Raw} from './html.ts';
import {icon} from './icons.ts';
import type {Session} from '../services.ts';
import {ROLE_LABEL, staff} from '../policy.ts';

export interface Page { title: string; body: Raw; session?: Session | null; active?: string; narrow?: boolean; crumb?: string }

const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
export const brandMark = () => raw('<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0B1F4B"/><rect x="8" y="11" width="6" height="13" rx="3" fill="#F5B83D"/><circle cx="21" cy="10.5" r="3.5" fill="#6FA0FF"/><rect x="17.5" y="16" width="7" height="8" rx="3.5" fill="#fff"/></svg>');
export const brandWord = () => html`<span class="word">unespacio<b>aula</b></span>`;

function navItems(s: Session): {k: string; href: string; label: string; ic: string}[] {
  const items = [{k: 'inicio', href: '/app', label: 'Inicio', ic: 'home'}];
  if (staff(s.role)) items.push({k: 'alumnos', href: '/app/alumnos', label: 'Alumnos', ic: 'book'}, {k: 'personas', href: '/app/personas', label: s.kind === 'academy' ? 'Equipo y accesos' : 'Accesos', ic: 'key'});
  if (s.role === 'student' || s.role === 'family') items.push({k: 'alumnos', href: `/app/alumnos/${s.studentId}`, label: s.role === 'family' ? 'Mi hijo o hija' : 'Mi ficha', ic: 'book'});
  return items;
}

function shell(p: Page, s: Session) {
  const items = navItems(s);
  return html`
<div class="app">
  <aside class="side" id="side" aria-label="Navegación">
    <a class="brand" href="/app">${brandMark()}${brandWord()}</a>
    <nav class="nav" aria-label="Principal">
      <span class="grp">${staff(s.role) ? 'Trabajo diario' : 'Mi espacio'}</span>
      ${items.map(i => html`<a href="${i.href}"${raw(p.active === i.k ? ' aria-current="page"' : '')}>${icon(i.ic, 19)}<span>${i.label}</span></a>`)}
      <span class="grp">Cuenta</span>
      <a href="/app/cuenta"${raw(p.active === 'cuenta' ? ' aria-current="page"' : '')}>${icon('user', 19)}<span>Mi cuenta</span></a>
    </nav>
    <div class="side-foot">
      <form method="post" action="/salir"><input type="hidden" name="_csrf" value="${s.csrf}"><button class="signout" type="submit">${icon('out', 18)}<span>Cerrar sesión</span></button></form>
    </div>
  </aside>
  <div class="scrim" data-toggle="side"></div>
  <div class="main-col">
    <header class="bar">
      <button class="icon-btn menu" type="button" data-toggle="side" aria-label="Abrir menú" aria-controls="side">${icon('menu')}</button>
      <span class="crumb"><b>${p.crumb ?? p.title}</b></span>
      <div class="bar-user"><span class="bar-who"><b>${s.name}</b><small>${ROLE_LABEL[s.role]} · ${s.workspaceName}</small></span><span class="avatar">${initials(s.name)}</span></div>
    </header>
    <main id="main" class="${p.narrow ? 'narrow' : ''}">${p.body}</main>
  </div>
</div>`;
}

function guest(p: Page) {
  return html`
<div class="guest">
  <aside class="guest-brand">
    <a class="brand" href="/">${brandMark()}${brandWord()}</a>
    <div class="guest-copy">
      <h2>Menos tiempo organizando.<br>Más tiempo enseñando.</h2>
      <ul>
        <li>${icon('book', 20)}<span><b>Una ficha por alumno</b>Todas sus materias, clases y tareas en un solo sitio.</span></li>
        <li>${icon('users', 20)}<span><b>Profesores y academias</b>Mismo producto, con permisos adaptados a cada perfil.</span></li>
        <li>${icon('shield', 20)}<span><b>Datos de menores protegidos</b>Cada centro está aislado de los demás. Las familias solo ven lo de su hijo o hija.</span></li>
      </ul>
    </div>
    <small class="guest-foot">Unespacio Aula · <a href="/privacidad">Privacidad</a></small>
  </aside>
  <main id="main" class="guest-main"><div class="guest-box">${p.body}</div></main>
</div>`;
}

export function layout(p: Page): string {
  const s = p.session && !p.session.noSpace ? p.session : null;
  const wide = !!s;
  return html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0B1F4B">
<title>${p.title} · Unespacio Aula</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%230B1F4B'/%3E%3Crect x='8' y='11' width='6' height='13' rx='3' fill='%23F5B83D'/%3E%3Ccircle cx='21' cy='10.5' r='3.5' fill='%236FA0FF'/%3E%3C/svg%3E">
<link rel="preload" href="/static/fonts/jakarta.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/app.css">
<script src="/static/app.js" defer></script>
</head>
<body class="${wide ? 'in-app' : 'in-guest'}">
<a class="skip" href="#main">Saltar al contenido</a>
${wide ? shell(p, s!) : guest(p)}
</body>
</html>`.s;
}

export const csrfField = (t: string) => html`<input type="hidden" name="_csrf" value="${t}">`;
export const errorBox = (msg?: string) => msg ? html`<p class="alert error" role="alert">${icon('alert', 18)}<span>${msg}</span></p>` : '';
export const okBox = (msg?: string) => msg ? html`<p class="alert ok" role="status">${icon('check', 18)}<span>${msg}</span></p>` : '';
export const noteBox = (msg: Raw | string) => html`<p class="alert warn" role="note">${icon('info', 18)}<span>${msg}</span></p>`;
