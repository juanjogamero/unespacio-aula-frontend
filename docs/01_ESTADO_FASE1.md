# Estado de la Fase 1 (base segura)

Leyenda: **Implementado y verificado** = hay prueba automática o comprobación real que lo demuestra. **Implementado, sin verificar** = código escrito, sin prueba suficiente. **Pendiente**.

## Implementado y verificado (26 pruebas automáticas + recorrido real en Chrome, escritorio y móvil 390 px)
- Registro de profesor particular y academia; el correo debe verificarse antes de entrar; enlace de un solo uso.
- Registrar un correo existente no revela que existe (respuesta idéntica + aviso al titular).
- Recuperación de contraseña: un solo uso, caducidad, cierra todas las sesiones, no revela cuentas.
- Login/logout, bloqueo tras 5 fallos, limitación de ritmo (429), Argon2id, solo se guarda el hash de la sesión, cookie HttpOnly/SameSite=Lax, CSRF (token + Sec-Fetch-Site), CSP y cabeceras, escape de HTML.
- Invitaciones (docente, alumno, familiar): ligadas al correo, un solo uso, caducan (7 días), anulables, no se puede invitar a roles superiores; un acceso de alumno y uno familiar activos por alumno.
- Roles y permisos en servidor con matriz probada; alumno/familiar solo ven su alumno; profesor de academia sin grupos no ve alumnos.
- Aislamiento entre espacios: probado manipulando IDs (404 sin filtrar existencia) **y** a nivel de base de datos (RLS, claves compuestas, rol de app sin BYPASSRLS ni DELETE en alumnos, auditoría append-only). Prueba de mutación: desactivando RLS falla la prueba de RLS.
- Baja de accesos inmediata; cambio de espacio solo a espacios propios; persistencia entre sesiones/dispositivos.
- Un usuario puede pertenecer a varios espacios (p. ej. profesor en dos academias).
- Interfaz responsive (sin desbordes ni errores de consola), estados vacíos, mensajes explicativos.

## Implementado, sin verificar
- Envío SMTP real de correos (solo probada la cola `email_outbox`).
- `Dockerfile` y `compose.yaml` (no hay Docker en el entorno de desarrollo; compilación TypeScript y arranque de `dist/` sí comprobados).
- Accesibilidad: base semántica y foco visible, sin auditoría con lector de pantalla ni axe.

## Pendiente (fases siguientes o antes del piloto)
- Política de privacidad y condiciones **definitivas** (hoy borrador; requiere asesoramiento legal). Registro de consentimiento de familias más detallado.
- Exportación y borrado de datos de una persona/espacio (RGPD), retención de auditoría.
- Copias cifradas automáticas y restauración ensayada; HTTPS en servidor real; revisión de seguridad externa.
- Cambio de correo, doble factor (opcional), gestión de plan/suscripción (alta comercial manual).
- Alumnos completos, materias, grupos, calendario, sesiones, materiales, tareas, entregas, resúmenes familiares, cuotas (Fases 2-4).

## No se afirma
Que esté lista para vender ni para datos reales de menores (brief §9.7).
