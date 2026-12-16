import {html, raw} from './html.ts';
import {layout, csrfField, errorBox, okBox} from './layout.ts';
import type {Session, Student, Member, Invitation, InviteInfo} from '../services.ts';
import {ROLE_LABEL, invitableRoles, canManageStudents, staff, type Role} from '../policy.ts';

const fmtDate = (d: string | Date) => new Date(d).toLocaleDateString('es-ES', {day: 'numeric', month: 'short', year: 'numeric'});

export const landing = () => layout({title: 'Menos organización, más enseñanza', narrow: true, body: html`
<section class="hero">
  <h1>Tu aula de refuerzo, <em>organizada sin esfuerzo</em></h1>
  <p class="lead">Alumnos, clases, tareas y familias en un solo sitio. Pensado para profesores particulares y academias pequeñas.</p>
  <p class="actions"><a class="btn" href="/registro">Crear mi espacio</a> <a class="btn ghost" href="/entrar">Ya tengo cuenta</a></p>
</section>`});

export const signupPage = (t: string, v: Record<string, string> = {}, error?: string) => layout({title: 'Crear mi espacio', narrow: true, body: html`
<h1>Crea tu espacio</h1>
${errorBox(error)}
<form method="post" action="/registro" class="form" novalidate>
  ${csrfField(t)}
  <fieldset><legend>¿Cómo vas a trabajar?</legend>
    <label class="choice"><input type="radio" name="kind" value="private" ${raw(v.kind !== 'academy' ? 'checked' : '')}><span><b>Profesor particular</b><small>Un espacio con tus alumnos, organizado por alumno.</small></span></label>
    <label class="choice"><input type="radio" name="kind" value="academy" ${raw(v.kind === 'academy' ? 'checked' : '')}><span><b>Academia</b><small>Varios docentes, grupos y alumnos.</small></span></label>
  </fieldset>
  <label>Nombre del espacio<input name="workspaceName" required maxlength="120" value="${v.workspaceName ?? ''}" placeholder="Ej.: Refuerzo con Marta / Academia Sol"></label>
  <label>Tu nombre<input name="name" autocomplete="name" required maxlength="120" value="${v.name ?? ''}"></label>
  <label>Correo electrónico<input name="email" type="email" autocomplete="email" required value="${v.email ?? ''}"></label>
  <label>Contraseña<input name="password" type="password" autocomplete="new-password" required minlength="10"><small>Mínimo 10 caracteres.</small></label>
  <label class="check"><input type="checkbox" name="terms" value="1" required> <span>He leído la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a> y acepto las condiciones.</span></label>
  <button class="btn" type="submit">Crear cuenta</button>
</form>
<p class="muted">¿Ya tienes cuenta? <a href="/entrar">Entrar</a></p>`});

export const checkEmailPage = (email?: string) => layout({title: 'Revisa tu correo', narrow: true, body: html`
<h1>Revisa tu correo</h1>
<p>Si los datos son correctos, te hemos enviado un mensaje${email ? html` a <b>${email}</b>` : ''} con las instrucciones. Ábrelo desde este mismo dispositivo si puedes.</p>
<p class="muted">¿No llega? Mira en «no deseados» y espera un par de minutos.</p>`});

export const loginPage = (t: string, opts: {error?: string; ok?: string; email?: string; unverified?: boolean} = {}) => layout({title: 'Entrar', narrow: true, body: html`
<h1>Entrar</h1>
${okBox(opts.ok)}${errorBox(opts.error)}
${opts.unverified ? html`<form method="post" action="/verificar/reenviar" class="inline">${csrfField(t)}<input type="hidden" name="email" value="${opts.email ?? ''}"><button class="btn ghost" type="submit">Reenviar el correo de confirmación</button></form>` : ''}
<form method="post" action="/entrar" class="form">
  ${csrfField(t)}
  <label>Correo electrónico<input name="email" type="email" autocomplete="username" required value="${opts.email ?? ''}"></label>
  <label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
  <button class="btn" type="submit">Entrar</button>
</form>
<p class="muted"><a href="/recuperar">He olvidado mi contraseña</a> · <a href="/registro">Crear mi espacio</a></p>`});

export const recoverPage = (t: string) => layout({title: 'Recuperar contraseña', narrow: true, body: html`
<h1>Recuperar contraseña</h1>
<p>Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.</p>
<form method="post" action="/recuperar" class="form">${csrfField(t)}
  <label>Correo electrónico<input name="email" type="email" autocomplete="email" required></label>
  <button class="btn" type="submit">Enviar enlace</button></form>`});

export const resetPage = (t: string, token: string, error?: string) => layout({title: 'Nueva contraseña', narrow: true, body: html`
<h1>Elige una contraseña nueva</h1>${errorBox(error)}
<form method="post" action="/restablecer" class="form">${csrfField(t)}<input type="hidden" name="token" value="${token}">
  <label>Contraseña nueva<input name="password" type="password" autocomplete="new-password" required minlength="10"><small>Mínimo 10 caracteres. Al cambiarla se cerrarán tus sesiones abiertas.</small></label>
  <button class="btn" type="submit">Guardar contraseña</button></form>`});

export const messagePage = (title: string, text: string, link?: [string, string]) => layout({title, narrow: true, body: html`
<h1>${title}</h1><p>${text}</p>${link ? html`<p><a class="btn" href="${link[0]}">${link[1]}</a></p>` : ''}`});

export const invitePage = (info: InviteInfo, t: string, token: string, viewer: Session | null, error?: string) => layout({title: 'Invitación', narrow: true, body: html`
<h1>Te han invitado a ${info.workspaceName}</h1>
<p>Acceso como <b>${ROLE_LABEL[info.role]}</b>${info.studentName ? html` de <b>${info.studentName}</b>` : ''}, para <b>${info.email}</b>.</p>
${errorBox(error)}
${info.userExists
  ? (viewer && viewer.email === info.email
    ? html`<form method="post" action="/invitacion/${token}" class="form">${csrfField(t)}<button class="btn" type="submit">Aceptar invitación</button></form>`
    : html`<p>Ya tienes cuenta con este correo. <a href="/entrar">Inicia sesión</a> y vuelve a abrir el enlace de la invitación.</p>`)
  : html`<form method="post" action="/invitacion/${token}" class="form">${csrfField(t)}
      <label>Tu nombre<input name="name" autocomplete="name" required maxlength="120"></label>
      <label>Contraseña<input name="password" type="password" autocomplete="new-password" required minlength="10"><small>Mínimo 10 caracteres.</small></label>
      <label class="check"><input type="checkbox" name="terms" value="1" required> <span>He leído la <a href="/privacidad" target="_blank" rel="noopener">política de privacidad</a> y acepto las condiciones.</span></label>
      <button class="btn" type="submit">Crear mi acceso</button></form>`}`});

export const privacyPage = (s: Session | null) => layout({title: 'Privacidad', session: s, narrow: true, body: html`
<h1>Privacidad</h1>
<p class="alert warn"><b>Borrador pendiente de revisión legal.</b> Este texto no es la política definitiva y no debe usarse con datos reales de menores hasta que se redacte con asesoramiento (RGPD y LOPDGDD).</p>
<p>Principios técnicos aplicados: solo se guardan los datos imprescindibles (nombre, nivel y correo), cada espacio está aislado de los demás, las contraseñas se guardan cifradas de forma irreversible y las familias solo ven la información de su propio alumno.</p>`});

// ---------- Aplicación ----------
export function home(s: Session, data: {students: number; invitations: number; members: number; studentName?: string | null}) {
  const staffView = staff(s.role);
  const steps = staffView ? [
    {done: data.students > 0, title: 'Añade tu primer alumno', text: 'Una sola ficha por alumno, con todas sus materias.', href: '/app/alumnos/nuevo', cta: 'Añadir alumno'},
    {done: data.invitations + data.members > 1, title: s.kind === 'academy' ? 'Invita a tu equipo y a las familias' : 'Invita al alumno o a su familia', text: 'Reciben un correo con un enlace personal y de un solo uso.', href: '/app/personas', cta: 'Invitar'},
  ] : [];
  return layout({title: 'Inicio', session: s, active: 'inicio', body: html`
<h1>Hola, ${s.name.split(' ')[0]}</h1>
${staffView ? html`
<section aria-labelledby="first"><h2 id="first">Primeros pasos</h2>
<ol class="steps">${steps.map(st => html`<li class="${st.done ? 'done' : ''}"><div><b>${st.title}</b><span>${st.text}</span></div>${st.done ? html`<span class="tag">Hecho</span>` : html`<a class="btn small" href="${st.href}">${st.cta}</a>`}</li>`)}</ol></section>
<section><h2>Tu espacio</h2><dl class="facts"><div><dt>Alumnos</dt><dd>${data.students}</dd></div><div><dt>Accesos activos</dt><dd>${data.members}</dd></div><div><dt>Invitaciones pendientes</dt><dd>${data.invitations}</dd></div></dl>
<p class="muted">Próximamente: clases y calendario, tareas y entregas, resúmenes para familias.</p></section>`
: s.role === 'academy_teacher' ? html`<p>Todavía no tienes grupos asignados. Cuando el administrador te asigne un grupo, aparecerá aquí con sus alumnos.</p>`
: html`<p>${s.role === 'family' ? 'Aquí verás la información que el profesorado publique sobre' : 'Aquí verás tus clases y tareas,'} ${data.studentName ? html`<b>${data.studentName}</b>` : 'tu espacio'}. De momento no hay nada publicado.</p>`}
`});
}

export function students(s: Session, list: Student[], q: string, ok?: string) {
  return layout({title: 'Alumnos', session: s, active: 'alumnos', body: html`
<div class="head"><h1>Alumnos</h1>${canManageStudents(s) ? html`<a class="btn" href="/app/alumnos/nuevo">Añadir alumno</a>` : ''}</div>
${okBox(ok)}
<form method="get" class="search" role="search"><label class="sr">Buscar alumno<input name="q" type="search" value="${q}" placeholder="Buscar por nombre"></label><button class="btn ghost" type="submit">Buscar</button></form>
${list.length ? html`<ul class="rows">${list.map(x => html`<li><a href="/app/alumnos/${x.id}"><b>${x.full_name}</b><span>${x.level ?? ''}</span></a></li>`)}</ul>`
  : html`<div class="empty"><p>${q ? 'Ningún alumno coincide con la búsqueda.' : 'Aún no has añadido ningún alumno.'}</p>${q ? '' : html`<a class="btn" href="/app/alumnos/nuevo">Añadir el primero</a>`}</div>`}`});
}

export const studentForm = (s: Session, t: string, st?: Student, error?: string) => layout({title: st ? 'Editar alumno' : 'Nuevo alumno', session: s, active: 'alumnos', narrow: true, body: html`
<h1>${st ? 'Editar alumno' : 'Nuevo alumno'}</h1>${errorBox(error)}
<form method="post" action="${st ? `/app/alumnos/${st.id}/editar` : '/app/alumnos'}" class="form">${csrfField(t)}
  <label>Nombre y apellidos<input name="fullName" required maxlength="120" value="${st?.full_name ?? ''}"></label>
  <label>Curso o nivel<input name="level" maxlength="60" value="${st?.level ?? ''}" placeholder="Ej.: 2.º ESO"><small>Opcional. Pide solo los datos necesarios.</small></label>
  <button class="btn" type="submit">Guardar</button> <a class="btn ghost" href="/app/alumnos">Cancelar</a></form>`});

export function studentDetail(s: Session, st: Student, t: string, access: Member[], ok?: string, error?: string) {
  const manage = canManageStudents(s);
  const has = (r: Role) => access.some(m => m.role === r);
  return layout({title: st.full_name, session: s, active: 'alumnos', body: html`
<div class="head"><h1>${st.full_name}</h1>${manage ? html`<a class="btn ghost" href="/app/alumnos/${st.id}/editar">Editar</a>` : ''}</div>
${okBox(ok)}${errorBox(error)}
<p class="muted">${st.level ?? 'Sin curso indicado'}</p>
${manage ? html`<section><h2>Accesos de ${st.full_name.split(' ')[0]}</h2>
  ${access.length ? html`<ul class="rows">${access.map(m => html`<li><div><b>${m.name}</b><span>${ROLE_LABEL[m.role]} · ${m.email}</span></div>
    <form method="post" action="/app/personas/${m.id}/baja" data-confirm="¿Seguro?">${csrfField(t)}<button class="link danger" type="submit">Dar de baja</button></form></li>`)}</ul>` : html`<p class="muted">Todavía no tiene accesos.</p>`}
  <form method="post" action="/app/invitaciones" class="form row">${csrfField(t)}<input type="hidden" name="studentId" value="${st.id}">
    <label>Invitar por correo<input name="email" type="email" required></label>
    <label>Como<select name="role">${!has('student') ? html`<option value="student">Alumno</option>` : ''}${!has('family') ? html`<option value="family">Familiar</option>` : ''}</select></label>
    <button class="btn" type="submit"${raw(has('student') && has('family') ? ' disabled' : '')}>Enviar invitación</button></form>
  <p class="muted">El alumno ve solo su ficha. El familiar ve solo la información que publiques sobre este alumno.</p></section>` : ''}
<section><h2>Actividad</h2><div class="empty"><p>Aquí aparecerán sus clases, tareas y resúmenes cuando estén disponibles.</p></div></section>`});
}

export function people(s: Session, t: string, members: Member[], invs: Invitation[], ok?: string, error?: string) {
  const roles = invitableRoles(s).filter(r => r === 'academy_teacher');
  return layout({title: 'Accesos', session: s, active: 'personas', body: html`
<h1>${s.kind === 'academy' ? 'Equipo y accesos' : 'Accesos'}</h1>${okBox(ok)}${errorBox(error)}
${roles.length ? html`<section><h2>Invitar a un docente</h2>
<form method="post" action="/app/invitaciones" class="form row">${csrfField(t)}<input type="hidden" name="role" value="academy_teacher">
  <label>Correo del docente<input name="email" type="email" required></label><button class="btn" type="submit">Enviar invitación</button></form>
<p class="muted">Para dar acceso a un alumno o a su familia, abre su ficha en <a href="/app/alumnos">Alumnos</a>.</p></section>`
: html`<p class="muted">Para dar acceso a un alumno o a su familia, abre su ficha en <a href="/app/alumnos">Alumnos</a>.</p>`}
<section><h2>Con acceso</h2><ul class="rows">${members.map(m => html`<li><div><b>${m.name}</b><span>${ROLE_LABEL[m.role]}${m.student_name ? ` de ${m.student_name}` : ''} · ${m.email}</span></div>
  ${m.user_id !== s.userId && invitableRoles(s).includes(m.role) ? html`<form method="post" action="/app/personas/${m.id}/baja" data-confirm="¿Seguro?">${csrfField(t)}<button class="link danger" type="submit">Dar de baja</button></form>` : html`<span class="tag">${m.user_id === s.userId ? 'Tú' : 'Responsable'}</span>`}</li>`)}</ul></section>
<section><h2>Invitaciones pendientes</h2>${invs.length ? html`<ul class="rows">${invs.map(i => html`<li><div><b>${i.email}</b><span>${ROLE_LABEL[i.role]}${i.student_name ? ` de ${i.student_name}` : ''} · caduca el ${fmtDate(i.expires_at)}</span></div>
  <form method="post" action="/app/invitaciones/${i.id}/anular">${csrfField(t)}<button class="link danger" type="submit">Anular</button></form></li>`)}</ul>` : html`<p class="muted">No hay invitaciones pendientes.</p>`}</section>`});
}

export const account = (s: Session, t: string, ok?: string, error?: string) => layout({title: 'Mi cuenta', session: s, active: 'cuenta', narrow: true, body: html`
<h1>Mi cuenta</h1>${okBox(ok)}${errorBox(error)}
<section><h2>Datos</h2><p class="muted">${s.email}</p>
<form method="post" action="/app/cuenta" class="form">${csrfField(t)}<label>Nombre<input name="name" required maxlength="120" value="${s.name}"></label><button class="btn" type="submit">Guardar</button></form></section>
<section><h2>Cambiar contraseña</h2>
<form method="post" action="/app/cuenta/contrasena" class="form">${csrfField(t)}
  <label>Contraseña actual<input name="current" type="password" autocomplete="current-password" required></label>
  <label>Contraseña nueva<input name="next" type="password" autocomplete="new-password" required minlength="10"></label>
  <button class="btn" type="submit">Cambiar contraseña</button></form></section>
${s.spaces.length > 1 ? html`<section><h2>Cambiar de espacio</h2><form method="post" action="/app/espacio" class="form row">${csrfField(t)}
  <label>Espacio<select name="workspaceId">${s.spaces.map(x => html`<option value="${x.id}"${raw(x.id === s.workspaceId ? ' selected' : '')}>${x.name} (${ROLE_LABEL[x.role]})</option>`)}</select></label><button class="btn" type="submit">Cambiar</button></form></section>` : ''}
<section><form method="post" action="/app/cuenta/cerrar-todas">${csrfField(t)}<button class="btn ghost" type="submit">Cerrar sesión en todos los dispositivos</button></form></section>`});
