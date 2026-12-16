import {html, raw, Raw} from './html.ts';
import type {Session} from '../services.ts';
import {ROLE_LABEL, staff} from '../policy.ts';

export interface Page { title: string; body: Raw; session?: Session | null; csrf?: string; active?: string; narrow?: boolean }

function nav(s: Session, active?: string) {
  const items: [string, string, string][] = [['inicio', '/app', 'Inicio']];
  if (staff(s.role)) items.push(['alumnos', '/app/alumnos', 'Alumnos'], ['personas', '/app/personas', s.kind === 'academy' ? 'Equipo y accesos' : 'Accesos']);
  if (s.role === 'student' || s.role === 'family') items.push(['alumnos', `/app/alumnos/${s.studentId}`, s.role === 'family' ? 'Mi hijo/a' : 'Mi ficha']);
  items.push(['cuenta', '/app/cuenta', 'Mi cuenta']);
  return html`<nav class="nav" aria-label="Principal">${items.map(([k, href, label]) =>
    html`<a href="${href}"${raw(active === k ? ' aria-current="page"' : '')}>${label}</a>`)}</nav>`;
}

export function layout(p: Page): string {
  const s = p.session;
  return html`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${p.title} · Unespacio Aula</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect x='2' y='2' width='12' height='12' rx='2' ry='6' fill='none' stroke='%231f5f5b' stroke-width='2'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/static/app.css">
<script src="/static/app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Saltar al contenido</a>
<header class="top">
  <a class="brand" href="${s ? '/app' : '/'}"><span class="mark" aria-hidden="true"></span>Unespacio <b>Aula</b></a>
  ${s && !s.noSpace ? nav(s, p.active) : ''}
  <div class="who">${s ? html`
    <span class="who-name">${s.name}<small>${s.noSpace ? '' : `${ROLE_LABEL[s.role]} · ${s.workspaceName}`}</small></span>
    <form method="post" action="/salir"><input type="hidden" name="_csrf" value="${s.csrf}"><button class="link" type="submit">Salir</button></form>`
    : html`<a href="/entrar">Entrar</a>`}</div>
</header>
<main id="main" class="${p.narrow ? 'narrow' : ''}">${p.body}</main>
<footer class="foot"><a href="/privacidad">Privacidad</a> · Unespacio Aula</footer>
</body>
</html>`.s;
}

export const csrfField = (t: string) => html`<input type="hidden" name="_csrf" value="${t}">`;
export const errorBox = (msg?: string) => msg ? html`<p class="alert error" role="alert">${msg}</p>` : '';
export const okBox = (msg?: string) => msg ? html`<p class="alert ok" role="status">${msg}</p>` : '';
