import {html, raw, Raw} from './html.ts';
import {layout, csrfField, errorBox, okBox, noteBox} from './layout.ts';
import {icon} from './icons.ts';
import type {Session, Student, Member, Invitation, InviteInfo} from '../services.ts';
import {ROLE_LABEL, invitableRoles, canManageStudents, staff, type Role} from '../policy.ts';

const fmtDate = (d: string | Date) => new Date(d).toLocaleDateString('es-ES', {day: 'numeric', month: 'short', year: 'numeric'});
const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const AV = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const col = (name: string) => AV[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length]!;
const avatar = (name: string, big = false) => html`<span class="avatar ${col(name)}${big ? ' big' : ''}" aria-hidden="true">${initials(name)}</span>`;
const head = (title: string, sub?: string | Raw, actions?: Raw | string) => html`<div class="page-head"><div><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ''}</div>${actions ? html`<div class="page-actions">${actions}</div>` : ''}</div>`;
const field = (label: string, input: Raw, hint?: string) => html`<label class="field"><span class="lbl">${label}</span>${input}${hint ? html`<small>${hint}</small>` : ''}</label>`;
const termsCheck = () => html`<label class="check"><input type="checkbox" name="terms" value="1" required><span>He leído la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a> y acepto las condiciones.</span></label>`;
const roleTag = (r: Role) => html`<span class="pill ${r === 'family' ? 'pill-warm' : r === 'student' ? 'pill-blue' : ''}">${ROLE_LABEL[r]}</span>`;

// ---------- Acceso (sin sesión) ----------
export const landing = () => layout({title: 'Menos organización, más enseñanza', body: html`
<h1>Tu aula de refuerzo, organizada</h1>
<p class="lead">Alumnos, clases, tareas y familias en un solo sitio. Pensado para profesores particulares y academias pequeñas.</p>
<div class="stack">
  <a class="btn lg" href="/registro">Crear mi espacio</a>
  <a class="btn ghost lg" href="/entrar">Ya tengo cuenta</a>
</div>
<p class="muted small">¿Te han invitado? Abre el enlace del correo que has recibido.</p>`});

export const signupPage = (t: string, v: Record<string, string> = {}, error?: string) => layout({title: 'Crear mi espacio', body: html`
<h1>Crea tu espacio</h1>
<p class="lead">Tardas un minuto.</p>
${errorBox(error)}
<form method="post" action="/registro" class="form" novalidate>
  ${csrfField(t)}
  <fieldset><legend>¿Cómo vas a trabajar?</legend>
    <div class="choices">
      <label class="choice"><input type="radio" name="kind" value="private" ${raw(v.kind !== 'academy' ? 'checked' : '')}><span>${icon('user', 22)}<b>Profesor particular</b><small>Un espacio con tus alumnos, organizado por alumno.</small></span></label>
      <label class="choice"><input type="radio" name="kind" value="academy" ${raw(v.kind === 'academy' ? 'checked' : '')}><span>${icon('users', 22)}<b>Academia</b><small>Varios docentes, grupos y alumnos.</small></span></label>
    </div>
  </fieldset>
  ${field('Nombre del espacio', html`<input name="workspaceName" required maxlength="120" value="${v.workspaceName ?? ''}" placeholder="Ej.: Refuerzo con Marta / Academia Sol">`)}
  ${field('Tu nombre', html`<input name="name" autocomplete="name" required maxlength="120" value="${v.name ?? ''}">`)}
  ${field('Correo electrónico', html`<input name="email" type="email" autocomplete="email" required value="${v.email ?? ''}">`)}
  ${field('Contraseña', html`<input name="password" type="password" autocomplete="new-password" required minlength="10">`, 'Mínimo 10 caracteres.')}
  ${termsCheck()}
  <button class="btn lg" type="submit">Crear cuenta</button>
</form>
<p class="muted">¿Ya tienes cuenta? <a href="/entrar">Entrar</a></p>`});

export const checkEmailPage = (email?: string) => layout({title: 'Revisa tu correo', body: html`
<div class="state-ic">${icon('mail', 28)}</div>
<h1>Revisa tu correo</h1>
<p class="lead">Si los datos son correctos, te hemos enviado un mensaje${email ? html` a <b>${email}</b>` : ''} con las instrucciones. Ábrelo desde este mismo dispositivo si puedes.</p>
<p class="muted">¿No llega? Mira en «no deseados» y espera un par de minutos.</p>`});

export const loginPage = (t: string, opts: {error?: string; ok?: string; email?: string; unverified?: boolean} = {}) => layout({title: 'Entrar', body: html`
<h1>Entrar</h1>
<p class="lead">Accede a tu espacio.</p>
${okBox(opts.ok)}${errorBox(opts.error)}
${opts.unverified ? html`<form method="post" action="/verificar/reenviar" class="inline">${csrfField(t)}<input type="hidden" name="email" value="${opts.email ?? ''}"><button class="btn ghost" type="submit">Reenviar el correo de confirmación</button></form>` : ''}
<form method="post" action="/entrar" class="form">
  ${csrfField(t)}
  ${field('Correo electrónico', html`<input name="email" type="email" autocomplete="username" required value="${opts.email ?? ''}">`)}
  ${field('Contraseña', html`<input name="password" type="password" autocomplete="current-password" required>`)}
  <button class="btn lg" type="submit">Entrar</button>
</form>
<p class="muted"><a href="/recuperar">He olvidado mi contraseña</a> · <a href="/registro">Crear mi espacio</a></p>`});

export const recoverPage = (t: string) => layout({title: 'Recuperar contraseña', body: html`
<h1>Recuperar contraseña</h1>
<p class="lead">Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.</p>
<form method="post" action="/recuperar" class="form">${csrfField(t)}
  ${field('Correo electrónico', html`<input name="email" type="email" autocomplete="email" required>`)}
  <button class="btn lg" type="submit">Enviar enlace</button></form>
<p class="muted"><a href="/entrar">Volver a entrar</a></p>`});

export const resetPage = (t: string, token: string, error?: string) => layout({title: 'Nueva contraseña', body: html`
<h1>Elige una contraseña nueva</h1>${errorBox(error)}
<form method="post" action="/restablecer" class="form">${csrfField(t)}<input type="hidden" name="token" value="${token}">
  ${field('Contraseña nueva', html`<input name="password" type="password" autocomplete="new-password" required minlength="10">`, 'Mínimo 10 caracteres. Al cambiarla se cerrarán tus sesiones abiertas.')}
  <button class="btn lg" type="submit">Guardar contraseña</button></form>`});

export const messagePage = (title: string, text: string, link?: [string, string]) => layout({title, body: html`
<h1>${title}</h1><p class="lead">${text}</p>${link ? html`<p><a class="btn lg" href="${link[0]}">${link[1]}</a></p>` : ''}`});

export const invitePage = (info: InviteInfo, t: string, token: string, viewer: Session | null, error?: string) => layout({title: 'Invitación', body: html`
<h1>Te han invitado a ${info.workspaceName}</h1>
<p class="lead">Acceso como <b>${ROLE_LABEL[info.role]}</b>${info.studentName ? html` de <b>${info.studentName}</b>` : ''}, para <b>${info.email}</b>.</p>
${errorBox(error)}
${info.userExists
  ? (viewer && viewer.email === info.email
    ? html`<form method="post" action="/invitacion/${token}" class="form">${csrfField(t)}<button class="btn lg" type="submit">Aceptar invitación</button></form>`
    : html`<p>Ya tienes cuenta con este correo. <a href="/entrar">Inicia sesión</a> y vuelve a abrir el enlace de la invitación.</p>`)
  : html`<form method="post" action="/invitacion/${token}" class="form">${csrfField(t)}
      ${field('Tu nombre', html`<input name="name" autocomplete="name" required maxlength="120">`)}
      ${field('Contraseña', html`<input name="password" type="password" autocomplete="new-password" required minlength="10">`, 'Mínimo 10 caracteres.')}
      ${termsCheck()}
      <button class="btn lg" type="submit">Crear mi acceso</button></form>`}`});

export const privacyPage = (s: Session | null) => layout({title: 'Privacidad', session: s, narrow: true, body: html`
${head('Privacidad')}
${noteBox(raw('<b>Borrador pendiente de revisión legal.</b> Este texto no es la política definitiva y no debe usarse con datos reales de menores hasta que se redacte con asesoramiento (RGPD y LOPDGDD).'))}
<div class="prose"><p>Principios técnicos aplicados: solo se guardan los datos imprescindibles (nombre, nivel y correo), cada espacio está aislado de los demás, las contraseñas se guardan cifradas de forma irreversible y las familias solo ven la información de su propio alumno.</p></div>`});

// ---------- Aplicación ----------
export function home(s: Session, data: {students: number; invitations: number; members: number; studentName?: string | null; recent?: Student[]}) {
  const staffView = staff(s.role);
  const steps = staffView ? [
    {done: data.students > 0, title: 'Añade tu primer alumno', text: 'Una sola ficha por alumno, con todas sus materias.', href: '/app/alumnos/nuevo', cta: 'Añadir alumno'},
    {done: data.invitations + data.members > 1, title: s.kind === 'academy' ? 'Invita a tu equipo y a las familias' : 'Invita al alumno o a su familia', text: 'Reciben un correo con un enlace personal y de un solo uso.', href: '/app/personas', cta: 'Invitar'},
  ] : [];
  const doneN = steps.filter(x => x.done).length;
  const kpi = (ic: string, cls: string, n: number | string, label: string) => html`<div class="kpi"><span class="kico ${cls}">${icon(ic, 22)}</span><div><b>${n}</b><small>${label}</small></div></div>`;
  return layout({title: 'Inicio', session: s, active: 'inicio', crumb: 'Inicio', body: html`
${head(`Hola, ${s.name.split(' ')[0]}`, staffView ? s.workspaceName : undefined, staffView ? html`<a class="btn" href="/app/alumnos/nuevo">${icon('plus', 18)}Añadir alumno</a>` : '')}
${staffView ? html`
<div class="kpis">${kpi('book', 'c1', data.students, 'Alumnos')}${kpi('users', 'c3', data.members, 'Accesos activos')}${kpi('mail', 'c2', data.invitations, 'Invitaciones pendientes')}${kpi('check', 'c4', `${doneN}/${steps.length}`, 'Primeros pasos')}</div>
<div class="grid2">
<section class="box"><div class="box-head"><h2>Primeros pasos</h2><span class="muted small">${doneN} de ${steps.length}</span></div>
<progress class="progress" max="${steps.length}" value="${doneN}" aria-label="Primeros pasos completados">${doneN} de ${steps.length}</progress>
<ul class="checklist">${steps.map(st => html`<li class="${st.done ? 'done' : ''}"><span class="tick">${st.done ? icon('check', 16) : ''}</span><div><b>${st.title}</b><span>${st.text}</span></div>${st.done ? '' : html`<a class="btn small" href="${st.href}">${st.cta}</a>`}</li>`)}</ul></section>
<section class="box"><div class="box-head"><h2>Alumnos recientes</h2><a class="small" href="/app/alumnos">Ver todos</a></div>
${data.recent?.length ? html`<ul class="list pad">${data.recent.map(x => html`<li><a class="cell-main plain" href="/app/alumnos/${x.id}">${avatar(x.full_name)}<span><b>${x.full_name}</b><span class="muted">${x.level ?? 'Sin curso'}</span></span></a></li>`)}</ul>` : html`<div class="empty flat">${icon('book', 24)}<p>Todavía no hay alumnos.</p></div>`}</section>
</div>
<p class="muted small">Próximamente en tu espacio: clases y calendario, tareas y entregas, resúmenes para familias.</p>`
: s.role === 'academy_teacher' ? html`<div class="empty">${icon('book', 28)}<h2>Todavía no tienes grupos asignados</h2><p>Cuando el administrador te asigne un grupo, aparecerá aquí con sus alumnos.</p></div>`
: html`<div class="empty">${icon('book', 28)}<h2>Todavía no hay nada publicado</h2><p>${s.role === 'family' ? 'Aquí verás la información que el profesorado publique sobre' : 'Aquí verás tus clases y tareas,'} ${data.studentName ? html`<b>${data.studentName}</b>` : 'tu espacio'}.</p></div>`}
`});
}

export function students(s: Session, list: Student[], q: string, ok?: string, view = 'tarjetas') {
  const tbl = view === 'lista';
  const qs = (v: string) => `?${q ? `q=${encodeURIComponent(q)}&` : ''}vista=${v}`;
  return layout({title: 'Alumnos', session: s, active: 'alumnos', body: html`
${head('Alumnos', `${list.length} ${list.length === 1 ? 'alumno' : 'alumnos'}${q ? ' encontrados' : ''}`, canManageStudents(s) ? html`<a class="btn" href="/app/alumnos/nuevo">${icon('plus', 18)}Añadir alumno</a>` : '')}
${okBox(ok)}
<div class="toolbar"><form method="get" class="searchbar" role="search"><input type="hidden" name="vista" value="${view}">${icon('search', 18)}<input name="q" type="search" value="${q}" placeholder="Buscar por nombre" aria-label="Buscar alumno"><button class="btn ghost small" type="submit">Buscar</button></form>
<div class="seg" role="group" aria-label="Vista"><a href="${qs('tarjetas')}"${raw(!tbl ? ' aria-current="true"' : '')}>${icon('grid', 17)}<span>Tarjetas</span></a><a href="${qs('lista')}"${raw(tbl ? ' aria-current="true"' : '')}>${icon('list', 17)}<span>Lista</span></a></div></div>
${!list.length ? html`<div class="empty">${icon('book', 28)}<h2>${q ? 'Ningún alumno coincide' : 'Aún no hay alumnos'}</h2><p>${q ? 'Prueba con otro nombre.' : 'Crea la ficha del primero. Después podrás invitar a su familia.'}</p>${q ? '' : html`<a class="btn" href="/app/alumnos/nuevo">Añadir el primero</a>`}</div>`
: tbl ? html`<div class="table" role="list"><div class="thead" aria-hidden="true"><span>Alumno</span><span>Curso o nivel</span><span></span></div>${list.map(x => html`<a class="trow" role="listitem" href="/app/alumnos/${x.id}"><span class="cell-main">${avatar(x.full_name)}<b>${x.full_name}</b></span><span class="muted">${x.level ?? '—'}</span><span class="go">${icon('chevron', 18)}</span></a>`)}</div>`
: html`<div class="cards">${list.map(x => html`<a class="scard ${col(x.full_name)}" href="/app/alumnos/${x.id}"><span class="sban"><b>${x.full_name}</b><span>${x.level ?? 'Sin curso indicado'}</span><span class="sava">${initials(x.full_name)}</span></span><span class="sfoot"><span>Ficha del alumno</span>${icon('chevron', 16)}</span></a>`)}</div>`}`});
}

export const studentForm = (s: Session, t: string, st?: Student, error?: string) => layout({title: st ? 'Editar alumno' : 'Nuevo alumno', session: s, active: 'alumnos', narrow: true, crumb: st ? 'Editar alumno' : 'Nuevo alumno', body: html`
${head(st ? 'Editar alumno' : 'Nuevo alumno', 'Pide solo los datos necesarios.')}${errorBox(error)}
<form method="post" action="${st ? `/app/alumnos/${st.id}/editar` : '/app/alumnos'}" class="box pad form">${csrfField(t)}
  ${field('Nombre y apellidos', html`<input name="fullName" required maxlength="120" value="${st?.full_name ?? ''}">`)}
  ${field('Curso o nivel', html`<input name="level" maxlength="60" value="${st?.level ?? ''}" placeholder="Ej.: 2.º ESO">`, 'Opcional.')}
  <div class="form-actions"><button class="btn" type="submit">Guardar</button><a class="btn ghost" href="/app/alumnos">Cancelar</a></div></form>`});

export function studentDetail(s: Session, st: Student, t: string, access: Member[], ok?: string, error?: string) {
  const manage = canManageStudents(s);
  const has = (r: Role) => access.some(m => m.role === r);
  return layout({title: st.full_name, session: s, active: 'alumnos', crumb: st.full_name, body: html`
<div class="hero ${col(st.full_name)}"><span class="avatar big">${initials(st.full_name)}</span><div><h1>${st.full_name}</h1><p>${st.level ?? 'Sin curso indicado'}</p></div>${manage ? html`<a class="btn light" href="/app/alumnos/${st.id}/editar">${icon('edit', 18)}Editar</a>` : ''}</div>
${okBox(ok)}${errorBox(error)}
<div class="two">
${manage ? html`<section class="box pad"><div class="box-head"><h2>Accesos de ${st.full_name.split(' ')[0]}</h2></div>
  ${access.length ? html`<ul class="list">${access.map(m => html`<li><div><b>${m.name}</b><span>${m.email}</span></div>${roleTag(m.role)}
    <form method="post" action="/app/personas/${m.id}/baja" data-confirm="¿Dar de baja este acceso? Podrás invitar de nuevo después.">${csrfField(t)}<button class="link danger" type="submit">Dar de baja</button></form></li>`)}</ul>` : html`<p class="muted">Todavía no tiene accesos.</p>`}
  ${has('student') && has('family') ? '' : html`<form method="post" action="/app/invitaciones" class="form invite">${csrfField(t)}<input type="hidden" name="studentId" value="${st.id}">
    <h3>Invitar por correo</h3>
    <div class="row2">${field('Correo', html`<input name="email" type="email" required>`)}
    ${field('Como', html`<select name="role">${!has('student') ? html`<option value="student">Alumno</option>` : ''}${!has('family') ? html`<option value="family">Familiar</option>` : ''}</select>`)}</div>
    <div class="form-actions"><button class="btn" type="submit">${icon('mail', 18)}Enviar invitación</button></div></form>`}
  <p class="muted small">El alumno ve solo su ficha. El familiar ve solo la información que publiques sobre este alumno.</p></section>` : ''}
<section class="box pad"><div class="box-head"><h2>Actividad</h2></div><div class="empty flat">${icon('book', 24)}<p>Aquí aparecerán sus clases, tareas y resúmenes cuando estén disponibles.</p></div></section>
</div>`});
}

export function people(s: Session, t: string, members: Member[], invs: Invitation[], ok?: string, error?: string) {
  const canTeacher = invitableRoles(s).includes('academy_teacher');
  return layout({title: 'Accesos', session: s, active: 'personas', body: html`
${head(s.kind === 'academy' ? 'Equipo y accesos' : 'Accesos', 'Quién puede entrar en tu espacio.')}${okBox(ok)}${errorBox(error)}
${canTeacher ? html`<section class="box pad"><div class="box-head"><h2>Invitar a un docente</h2></div>
<form method="post" action="/app/invitaciones" class="form inline-form">${csrfField(t)}<input type="hidden" name="role" value="academy_teacher">
  ${field('Correo del docente', html`<input name="email" type="email" required>`)}<button class="btn" type="submit">${icon('mail', 18)}Enviar invitación</button></form>
<p class="muted small">Para dar acceso a un alumno o a su familia, abre su ficha en <a href="/app/alumnos">Alumnos</a>.</p></section>`
: html`<p class="muted">Para dar acceso a un alumno o a su familia, abre su ficha en <a href="/app/alumnos">Alumnos</a>.</p>`}
<section class="box pad"><div class="box-head"><h2>Con acceso</h2><span class="muted small">${members.length}</span></div><ul class="list">${members.map(m => html`<li><span class="cell-main">${avatar(m.name)}<span><b>${m.name}</b><span class="muted">${m.email}${m.student_name ? ` · de ${m.student_name}` : ''}</span></span></span>${roleTag(m.role)}
  ${m.user_id !== s.userId && invitableRoles(s).includes(m.role) ? html`<form method="post" action="/app/personas/${m.id}/baja" data-confirm="¿Dar de baja este acceso?">${csrfField(t)}<button class="link danger" type="submit">Dar de baja</button></form>` : html`<span class="muted small">${m.user_id === s.userId ? 'Tú' : 'Responsable'}</span>`}</li>`)}</ul></section>
<section class="box pad"><div class="box-head"><h2>Invitaciones pendientes</h2><span class="muted small">${invs.length}</span></div>${invs.length ? html`<ul class="list">${invs.map(i => html`<li><div><b>${i.email}</b><span>${i.student_name ? `De ${i.student_name} · ` : ''}caduca el ${fmtDate(i.expires_at)}</span></div>${roleTag(i.role)}
  <form method="post" action="/app/invitaciones/${i.id}/anular">${csrfField(t)}<button class="link danger" type="submit">Anular</button></form></li>`)}</ul>` : html`<p class="muted">No hay invitaciones pendientes.</p>`}</section>`});
}

export const account = (s: Session, t: string, ok?: string, error?: string) => layout({title: 'Mi cuenta', session: s, active: 'cuenta', narrow: true, body: html`
${head('Mi cuenta', s.email)}${okBox(ok)}${errorBox(error)}
<section class="box pad"><div class="box-head"><h2>Datos</h2></div>
<form method="post" action="/app/cuenta" class="form">${csrfField(t)}${field('Nombre', html`<input name="name" required maxlength="120" value="${s.name}">`)}<div class="form-actions"><button class="btn" type="submit">Guardar</button></div></form></section>
<section class="box pad"><div class="box-head"><h2>Cambiar contraseña</h2></div>
<form method="post" action="/app/cuenta/contrasena" class="form">${csrfField(t)}
  ${field('Contraseña actual', html`<input name="current" type="password" autocomplete="current-password" required>`)}
  ${field('Contraseña nueva', html`<input name="next" type="password" autocomplete="new-password" required minlength="10">`, 'Mínimo 10 caracteres.')}
  <div class="form-actions"><button class="btn" type="submit">Cambiar contraseña</button></div></form></section>
${s.spaces.length > 1 ? html`<section class="box pad"><div class="box-head"><h2>Cambiar de espacio</h2></div><form method="post" action="/app/espacio" class="form">${csrfField(t)}
  ${field('Espacio', html`<select name="workspaceId">${s.spaces.map(x => html`<option value="${x.id}"${raw(x.id === s.workspaceId ? ' selected' : '')}>${x.name} (${ROLE_LABEL[x.role]})</option>`)}</select>`)}<div class="form-actions"><button class="btn" type="submit">${icon('swap', 18)}Cambiar</button></div></form></section>` : ''}
<section class="box pad"><div class="box-head"><h2>Seguridad</h2></div><form method="post" action="/app/cuenta/cerrar-todas">${csrfField(t)}<p class="muted">Cierra tu sesión en todos los dispositivos, también en este.</p><button class="btn ghost" type="submit">Cerrar sesión en todos los dispositivos</button></form></section>`});
