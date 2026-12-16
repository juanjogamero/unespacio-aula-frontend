# Unespacio Aula — Propuesta de producto, arquitectura y fases

Estado: propuesta inicial (16/12/2026). Distingo siempre **decidido / propuesto / pendiente de aprobación**.

## 1. Públicos y perfiles (confirmado por el brief)
Dos formas de trabajo en un único producto: **Profesor particular** (ficha única de alumno, sin cursos obligatorios) y **Academia** (grupos, docentes asignados).
Cinco perfiles: profesor particular, administrador de academia, profesor de academia, alumno, familiar autorizado.

## 2. Valor diferencial
No es un sitio donde subir PDF. Responde a «quién viene hoy, qué trabajó la última vez, qué queda pendiente y qué se cuenta a la familia»: continuidad entre clases, cierre de sesión en una operación, recurrencias, reutilización de tareas y resumen familiar revisado por el docente.

## 3. Alcance de la primera versión (MVP) y exclusiones
Dentro (fases 1-5 del brief): cuentas y espacios, alumnos/grupos, calendario y sesiones, materiales, tareas y entregas, familias, agenda diaria, cuotas manuales.
Fuera sin tu aprobación: IA, pagos/facturación, videoconferencia, chat en tiempo real, envíos automáticos por correo/WhatsApp a familias, app nativa.

## 4. Auditoría del repositorio previo (v0.11.4) — decisión: empezar de cero
Lo comprobado leyendo el código:
- Todo el dominio vive en **una sola tabla `records` con `payload jsonb`** (alumnos, tareas, entregas, sesiones…). Sin claves foráneas entre entidades ni restricciones reales; el aislamiento depende solo de filtros en JavaScript (`view()` filtra en memoria tras cargar **todos** los registros del espacio).
- Los **ficheros se guardan como `bytea` en PostgreSQL** (límite 10 MB): encarece copias y rendimiento.
- Un usuario solo puede tener **una** pertenencia (`memberships.user_id` es PK): no sirve a quien trabaje en dos centros.
- **No hay verificación de correo ni recuperación de contraseña** (confirmado en el brief y en el código).
- El código está muy compactado (líneas de hasta 250 caracteres, 2.500 líneas totales), difícil de mantener; la UI incluye un modo «DevelopmentGateway» con datos ficticios en navegador.
- Lo bueno: scrypt con hash de sesión, CSRF, idea de invitaciones y tests de integración. Se reutilizan **las ideas**, no el código.
No se toca ese repositorio.

## 5. Arquitectura propuesta (bajo coste, un solo servidor)
- **Node 22 + TypeScript + Fastify**, un único proceso; páginas **renderizadas en servidor** con HTML semántico y mejora progresiva (rápido en móvil, accesible, sin SPA que mantener). Se añadirá JS solo donde aporte (calendario).
- **PostgreSQL 16** (único almacén): tablas relacionales con claves foráneas **compuestas (id, workspace_id)** para impedir referencias entre espacios, y **Row-Level Security** como segunda barrera: aunque un fallo de código olvide un filtro, la base de datos no devuelve filas de otro espacio. La aplicación conecta con un rol sin privilegios (sin BYPASSRLS).
- Autorización centralizada en servidor (`policy.ts`), denegación por defecto, probada con una matriz rol × acción.
- Ficheros (fase 3): disco privado fuera del directorio público o almacenamiento S3 compatible, con comprobación de tipo/tamaño y descarga solo vía endpoint autorizado.
- Correo: SMTP (nodemailer) con tabla `email_outbox`; sin proveedor en desarrollo.
- Despliegue: contenedor Docker + Postgres + proxy HTTPS (Caddy, gratuito). `pg_dump` cifrado diario y restauración ensayada (fase 5).
- Coste previsto: un VPS pequeño (≈5-10 €/mes) + SMTP gratuito/económico. Todo open source.

## 6. Seguridad y menores
Argon2id, sesiones en cookie `HttpOnly`/`SameSite` con token guardado solo como hash, CSRF, limitación de intentos, cabeceras de seguridad, auditoría append-only sin datos personales innecesarios, minimización (alumno = nombre y nivel; sin DNI ni datos médicos), familias vinculadas a un alumno con aceptación de privacidad registrada, revocación de accesos. La conformidad RGPD/LOPDGDD requiere asesoramiento legal: lo técnico no la sustituye.

## 7. Fases (cada una cerrada con pruebas antes de pasar a la siguiente)
1. **Base segura**: cuentas, verificación de correo, recuperación, espacios, invitaciones, roles, aislamiento (RLS), persistencia. *(en construcción)*
2. Trabajo docente: alumnos completos, materias, grupos, clases y recurrencia, cierre de sesión.
3. Aprendizaje: materiales privados, tareas, entregas, calificación sencilla.
4. Ahorro diario: agenda del día, banco reutilizable, resúmenes familiares revisados, avisos internos, cuotas manuales.
5. Preparación comercial: endurecimiento, copias cifradas con restauración ensayada, privacidad (exportar/borrar), despliegue privado y piloto.

## 8. Criterios de aceptación de la Fase 1
1. Registro de profesor particular y de academia; no se puede usar la cuenta sin verificar el correo.
2. Recuperación de contraseña de un solo uso, con caducidad; invalida las sesiones activas.
3. Login/logout con sesión segura; bloqueo por intentos repetidos; sin revelar si un correo existe.
4. Administrador invita docente, alumno y familiar; el profesor particular invita alumno y familiar; invitaciones de un solo uso, caducan y se pueden revocar; el invitado solo obtiene el rol invitado.
5. Alumno y familiar solo ven su propio alumno; docente de academia sin grupos no ve alumnos (se amplía en Fase 2).
6. **Dos academias**: con IDs conocidos, ninguna lee, modifica ni invita en la otra (probado por API y a nivel de base de datos con RLS).
7. Datos persisten en PostgreSQL entre reinicios y dispositivos.
8. Pruebas automáticas verdes; instrucciones de arranque y despliegue; lista implementado/verificado/pendiente.
9. Interfaz usable en móvil, con estados vacíos que indican el siguiente paso.
