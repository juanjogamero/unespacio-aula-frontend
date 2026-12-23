import {html, raw, Raw} from './html.ts';
import {icon} from './icons.ts';
import type {Session} from '../services.ts';
import {ROLE_LABEL, staff} from '../policy.ts';

export interface Page { title: string; body: Raw; session?: Session | null; active?: string; narrow?: boolean; crumbs?: [string, string?][] }

const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
export const brandMark = () => raw('<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#1D4ED8"/><path d="M9 9v8.5a7 7 0 0 0 14 0V9" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>');
export const brandWord = () => html`<span class="word">Unespacio <b>Aula</b></span>`;

function navItems(s: Session): {k: string; href: string; label: string}[] {
  const items = [{k: 'inicio', href: '/app', label: 'Inicio'}];
  if (staff(s.role)) items.push({k: 'alumnos', href: '/app/alumnos', label: 'Alumnos'}, {k: 'personas', href: '/app/personas', label: s.kind === 'academy' ? 'Equipo y accesos' : 'Accesos'});
  if (s.role === 'student' || s.role === 'family') items.push({k: 'alumnos', href: `/app/alumnos/${s.studentId}`, label: s.role === 'family' ? 'Mi hijo o hija' : 'Mi ficha'});
  return items;
}

function shell(p: Page, s: Session) {
  const items = navItems(s);
  return html`
<header class="navbar">
  <button class="icon-btn menu" type="button" data-toggle="nav" aria-label="Abrir menú" aria-controls="nav" aria-expanded="false">${icon('menu')}</button>
  <a class="brand" href="/app">${brandMark()}${brandWord()}</a>
  <nav class="nav" id="nav" aria-label="Principal">
    ${items.map(i => html`<a href="${i.href}"${raw(p.active === i.k ? ' aria-current="page"' : '')}>${i.label}</a>`)}
  </nav>
  <details class="usermenu">
    <summary><span class="avatar">${initials(s.name)}</span><span class="who"><b>${s.name}</b><small>${ROLE_LABEL[s.role]}</small></span>${icon('chevron', 16)}</summary>
    <div class="menu-pop">
      <div class="menu-head"><b>${s.name}</b><small>${s.email}</small><small>${s.workspaceName}</small></div>
      <a href="/app/cuenta">${icon('user', 18)}Mi cuenta</a>
      <form method="post" action="/salir"><input type="hidden" name="_csrf" value="${s.csrf}"><button type="submit">${icon('out', 18)}Cerrar sesión</button></form>
    </div>
  </details>
</header>
<div class="subbar"><div class="wrap"><nav class="crumbs" aria-label="Ruta de navegación"><a href="/app">${s.workspaceName}</a>${p.crumbs?.map(c => html`${icon('chevron', 14)}${c[1] ? html`<a href="${c[1]}">${c[0]}</a>` : html`<span aria-current="page">${c[0]}</span>`}`) ?? ''}</nav></div></div>
<main id="main" class="wrap ${p.narrow ? 'narrow' : ''}">${p.body}</main>
<footer class="foot"><div class="wrap"><span>Unespacio Aula</span><a href="/privacidad">Privacidad</a></div></footer>`;
}

function guest(p: Page) {
  return html`
<header class="navbar guest-bar"><a class="brand" href="/">${brandMark()}${brandWord()}</a></header>
<main id="main" class="guest-main"><div class="guest-box">${p.body}</div></main>
<footer class="foot"><div class="wrap"><span>Unespacio Aula</span><a href="/privacidad">Privacidad</a></div></footer>`;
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
<meta name="theme-color" content="#1D4ED8">
<title>${p.title} · Unespacio Aula</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231D4ED8'/%3E%3Cpath d='M9 9v8.5a7 7 0 0 0 14 0V9' fill='none' stroke='%23fff' stroke-width='3.2' stroke-linecap='round'/%3E%3C/svg%3E">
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
