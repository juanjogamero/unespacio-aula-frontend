# Unespacio Aula · Frontend

Aplicación web educativa para **profesores particulares** y **pequeñas academias**. Código frontend modular en TypeScript, sin frameworks ni dependencias de ejecución. Esta es la implementación en curso del producto, no un HTML monolítico.

## Estado del proyecto (0.11.4)

**Implementado en la demostración:** interfaz modular con calendario mensual y semanal interactivo, dashboard docente reorganizado, clases con identidad visual por materia y espacio de temas navegable, navegación a pantalla completa, preferencias de densidad y movimiento; navegación y pantallas por perfil; pantalla de inicio de sesión; dashboard docente; clases y temas; materiales (texto, enlace, archivo); actividades; entregas y correcciones; agenda; ficha individual de alumno; creación básica de alumnos y grupos; formularios y diseño adaptable.

**Añadido en 0.11.4:** primeros pasos específicos por perfil, ocultables y recuperables desde Ayuda; explicaciones breves por pantalla; acciones con nombre visible, confirmaciones concretas, estado de guardado y corrección de la navegación de tareas del alumno. Se conserva la marca y la base de servidor.

**Añadido en 0.11.3:** recuperación del logotipo y favicon exactos de la versión 0.10, navegación azul marino, acceso original, tarjetas de alumnos y materias, y acentos educativos. Se mantienen los flujos, permisos, preparación del servidor y mejoras de navegación y búsqueda actuales.

**Añadido en 0.11.2:** recupera el color azul, lavanda, turquesa y rosa de Aula con acentos por materia y módulo, manteniendo el rediseño profesional y la preparación del servidor.

**Añadido en 0.11.0:** rediseño completo de la interfaz de producto: acceso de cuentas reales diferenciado del acceso de pruebas, navegación por perfil, identidad verde petróleo, nueva jornada semanal, panel del centro, directorio de alumnos buscable, estilo común en clases, agenda, materiales, familias, formularios y mensualidades. Se conserva un aviso de datos ficticios únicamente en el entorno público. Preparación de despliegue privado con Docker Compose, PostgreSQL persistente, puerto local, comprobación de disponibilidad y guía de instalación. Ver [guía del servidor](docs/despliegue/servidor.md). No se ha desplegado el backend en un servidor comercial.

**Añadido en 0.10.0:** Mi tarde con bloques simultáneos de refuerzo y materias diferentes, asistencia y preparación por alumno; banco de tareas, archivos y enlaces reutilizables con selección múltiple; portal familiar de solo lectura ligado a un alumno; borradores semanales calculados a partir de sesiones y entregas con publicación revisada; avisos calculados al abrir la aplicación; registro manual de mensualidades con mensajes copiables. En academia se mantienen grupos, permisos y profesores asignados. Las familias no reciben notas internas de clase ni datos de otros alumnos. No hay envío automático por correo o WhatsApp, pagos, facturación ni IA. El correo único por cuenta y un alumno por cuenta familiar son límites de esta iteración.

**Añadido en 0.9.0:** cierre de clase en un formulario (asistencia, qué se ha trabajado, objetivo siguiente y deberes opcionales); preparación automática de la próxima clase; reutilizar tareas; editar fichas y grupos; avisos a grupos; simulación de clases con fechas próximas y acceso a invitaciones solo desde el servidor privado.

**Backend creado en código:** servidor Node.js, PostgreSQL, acceso mediante sesiones y contraseñas, protección CSRF, permisos de organización, documentos privados, invitación para profesores/alumnos, actividad docente y pruebas de integración multiempresa. **No está desplegado en ningún VPS de producción**. No representa todavía cuentas verificadas ni un sistema listo para tratar datos de menores.

> ⚠️ **La URL de GitHub Pages es un entorno de desarrollo público con datos ficticios locales. No es una autenticación real ni debe usarse con información de menores.** La pantalla de acceso y una primera API real están implementadas en el repositorio, pero el servidor privado **no está alojado ni habilitado para usuarios reales**.

## Sitios

- [Entorno de desarrollo](https://juanjogamero.github.io/unespacio-aula-frontend/): abre la pantalla de acceso y permite entrar con cinco **cuentas de desarrollo**, identificadas como acceso técnico temporal. No solicita contraseñas de prueba.
- [Repositorio](https://github.com/juanjogamero/unespacio-aula-frontend): fuente y GitHub Actions.

La experiencia es única, con roles diferentes:

- **Profesor particular:** Mis alumnos, materias, sesiones, materiales, tareas individuales y cierre de clase en un minuto.
- **Profesor de academia:** dashboard, Mis clases, temas, materiales, tareas, entregas, sesiones, asistencia y avisos.
- **Administrador de academia:** grupos, alumnos, cambios de matrículas, responsables de grupo e invitaciones (reales solo en servidor privado).
- **Alumno:** Mi aprendizaje, tareas, respuestas y calificaciones.
- **Familia:** resumen publicado, asistencia, próximas clases y tareas pendientes de un alumno autorizado.

Los datos ficticios del entorno de desarrollo se guardan **solo en el navegador** (metadatos en `localStorage`, sesión de desarrollo en `sessionStorage`, archivos en IndexedDB), separados de cualquier cuenta real. Esto permite probar la continuidad entre sesiones y los perfiles en el mismo navegador, pero **no habilita seguridad, colaboración entre dispositivos, copias de seguridad ni almacenamiento privado**.

## Sistema de diseño de esta versión

La actualización 0.6 utiliza una composición distinta para calendario, grupos, temas y entregas, además de pantallas adaptadas para profesor particular y administración. Consulta [los principios de diseño 0.6](docs/design-0.6.md).


La UI se compone de `src/styles.css` (componentes y estructura existentes) y `src/design.css` (sistema visual v0.3). El segundo archivo introduce navegación de trabajo a pantalla completa, tipografía más sobria, superficies diferenciadas por contenido y tarjetas con acentos sólidos en lugar de degradados repetidos. El login presenta un formulario que usa la API en producción y un selector de cuentas ficticias solo en desarrollo; no se mezclan ambos modos.

La fuente IBM Plex se solicita a Google Fonts en el entorno de desarrollo. **Antes de utilizar datos personales reales**, habrá que revisar esta dependencia y, preferiblemente, alojar los recursos tipográficos en el propio dominio, además de configurar CSP estricta en el VPS.

## Desarrollo local

Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abre `http://127.0.0.1:4173/`. La compilación local de desarrollo incluye exclusivamente cuentas de prueba.

```bash
npm run check         # tipado, pruebas y compilación productiva
npm run build         # compilación productiva, sin datos ni cuentas de desarrollo
npm run pages:build   # compilación especial con datos ficticios para GitHub Pages
```

En producción, el frontend no permite seleccionar perfiles ni acceder a datos ficticios: requiere una sesión válida en `/api/v1/me/snapshot`. Hay una API Node.js en `server/`, con PostgreSQL, contraseñas seguras, sesiones HttpOnly y comprobación de permisos en el servidor. El servidor puede servir la interfaz y la API **desde el mismo origen**.

### Backend privado en entorno de pruebas

Requiere Node.js 22+, PostgreSQL 15+, `DATABASE_URL`, `APP_ORIGIN` y `API_PORT`. Tras configurar el entorno privado:

```bash
npm install
npm run db:migrate
npm run setup:owner    # con variables BOOTSTRAP_* de alta inicial
npm run build
npm run api
```

La configuración de ejemplo figura en `.env.example`. `NODE_ENV=production` exige `APP_ORIGIN` HTTPS; el alojamiento deberá terminar TLS con un proxy seguro. **No colocar secretos, cuentas reales o credenciales en GitHub Pages**. No usar con menores hasta superar los bloqueos descritos abajo.

## Código

```text
src/
  core/
    types.ts          Tipos y contratos API
    http.ts           Gateway de la API real (cookies same-origin, CSRF)
    development.ts    Datos ficticios persistentes solo en build de desarrollo
    local-files.ts    Archivos ficticios en IndexedDB, solo desarrollo
    security.ts       Escapado, validación de enlaces y archivos
    preferences.ts    Preferencias visuales no sensibles (locales)
  ui/
    app.ts            Sesión, navegación, acceso y formularios
    views.ts          Pantallas por rol
    helpers.ts        Utilidades de presentación
    icons.ts          Iconografía SVG
  main.ts             Arranque
  styles.css          Sistema visual
public/               HTML y favicon
scripts/              Compilación, publicación Pages y servidor local
.github/workflows/    Pruebas y despliegue de desarrollo
```

## Seguridad y siguiente fase

Revisar [requisitos de seguridad](docs/security.md), [contrato de API](docs/api-contract.md) y [arquitectura](docs/architecture.md) **antes de poner en funcionamiento el servidor privado**. GitHub Pages no ofrece controles de autenticación de servidores. Nunca utilizar el selector de roles de desarrollo como mecanismo de autorización.

**Bloqueadores para comercializar:** correo verificado, recuperación de contraseña, copias de seguridad y restauración probadas, límites de abuso y supervisión, escaneo de archivos, procedimientos de privacidad y borrado, revisión específica RGPD/LOPDGDD para menores, pruebas completas en el alojamiento final y un piloto supervisado. Los enlaces de invitación se generan pero aún se comparten manualmente. El frontend de desarrollo **no envía correos reales ni mensajes automáticos a familias**.

Las pruebas del repositorio incluyen PostgreSQL en CI, validaciones de aislamiento multiempresa y flujos docente/alumno. Esto verifica código en el entorno de pruebas, no la infraestructura productiva.

**Alcance MVP:** el documento maestro de producto está en `docs/producto/Documento_maestro_MVP_v2.md`. Precios, prueba gratuita y límites comerciales permanecen como hipótesis. No incluimos IA, pagos, facturación ni videoconferencias.

## Actualización de interfaz 0.6.0

Se ha rediseñado la experiencia del alumno con una portada editorial, una acción principal real, materias diferenciadas, tareas agrupadas por estado y agenda propia. Se ha refinado la tipografía y la jerarquía de las pantallas docentes sin alterar el logotipo. Las acciones dirigen a contenidos reales del `Snapshot`; no se muestran indicadores de progreso ficticios.

Esta fase **no añade autenticación de servidor**: la web pública de GitHub Pages sigue siendo un entorno de desarrollo con registros ficticios y almacenamiento del navegador. No utilizar datos personales reales de menores.
