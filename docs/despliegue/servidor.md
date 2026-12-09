# Preparación del servidor · Aula 0.11.0

**Estado:** paquete de instalación para revisión y preproducción, no autorización para tratar datos de menores. GitHub Pages continúa siendo una demostración pública. No hay un VPS contratado ni configurado desde este repositorio.

## Qué incluye

- Aplicación y API en un único contenedor Node 22, ejecutado sin root.
- PostgreSQL 16 con volumen persistente, sin publicar su puerto.
- Aplicación accesible únicamente por loopback del VPS; el proxy HTTPS se configura en ese servidor.
- La construcción de producción excluye la selección de roles y los módulos con datos ficticios.
- Migración inicial al arrancar, comprobación de salud y de conexión a la base, cierre ordenado.
- No hay credenciales de producción en Git ni dependencias de fuentes externas.

## Instalar en un VPS de pruebas

Requisitos: Linux con Docker y el complemento Compose, acceso administrativo, dominio y certificado HTTPS. El alojamiento debe quedar en una región adecuada al tratamiento de datos que se acuerde con los centros. Antes de instalar, revisa los puertos y las políticas de copias del proveedor.

1. Obtener el repositorio y revisar el commit que se va a instalar.
2. Copiar .env.server.example a .env.server. Protegerlo con chmod 600. Sustituir AULA_DB_PASSWORD por un secreto **hexadecimal**, generado con openssl rand -hex 32 (sin caracteres que necesiten escapar en una URL de PostgreSQL). No publicar ni enviar el archivo. APP_ORIGIN debe ser el origen HTTPS exacto, sin barra final.
3. Ejecutar:

~~~sh
docker compose --env-file .env.server up -d --build
docker compose --env-file .env.server ps
curl --fail http://127.0.0.1:4173/api/v1/ready
~~~

El puerto local no se abre a Internet. Para acceder mediante el dominio, configurar un proxy inverso **HTTPS** que dirija el dominio a 127.0.0.1:4173. Por ejemplo, una configuración de Caddy que deberá adaptar el administrador del VPS:

~~~caddyfile
aula.tudominio.es {
    reverse_proxy 127.0.0.1:4173
}
~~~

Antes de apuntar DNS o activar HTTPS, comprobar que el nombre y la configuración pertenecen al alojamiento. Restringir SSH y no abrir el puerto 5432 ni el 4173 públicamente. No activar el entorno de desarrollo en este servidor.

### Primera cuenta de prueba

El alta inicial no es un registro público. Crear un espacio educativo con una cuenta ficticia mediante las variables BOOTSTRAP_* de .env.example y npm run setup:owner dentro del contenedor. Pasarlas de forma temporal y privada; no incorporarlas al archivo de Compose, a Git ni a los logs. Se admite BOOTSTRAP_KIND=profesor o academia. El centro o docente invita después a las personas correspondientes. Ver server/setup.mjs. Revisar además la entrega de invitaciones, la verificación de identidad y la revocación antes de autorizar cuentas reales.

### Actualizar

Antes de actualizar, guardar una copia privada y verificar que se puede restaurar. Construir la nueva versión con docker compose --env-file .env.server up -d --build y consultar la disponibilidad. No ejecutar down -v: borraría los datos. Mantener el commit anterior y planificar el rollback incluyendo el esquema de base de datos; no revertir una migración sin comprobar compatibilidad.

## Copias de seguridad

Ejemplo de exportación manual con PostgreSQL (no sustituye la estrategia de respaldo):

~~~sh
umask 077
mkdir -p backups
docker compose --env-file .env.server exec -T postgres pg_dump -U aula -d aula -Fc > "backups/aula-$(date +%F-%H%M).dump"
~~~

Las copias contienen información privada. Cifrarlas, guardarlas fuera del servidor, limitar accesos, definir retención y probar la restauración en otra base aislada. No subir backups a Git ni a Pages. Este comando **no** es una programación de copias ni una prueba de recuperación.

## Puerta de salida a producción

- [ ] Alojamiento y dominio definitivo; TLS, firewall, vigilancia de errores y capacidad.
- [ ] Correo de verificación, recuperación de contraseñas y revocación de accesos e invitaciones.
- [ ] Limitación de intentos de acceso adecuada a la arquitectura del proxy.
- [ ] Escaneo de archivos y límites de almacenamiento, revisión de seguridad.
- [ ] Copias cifradas automáticas y restauración probada.
- [ ] Revisión de privacidad, autorizaciones y obligaciones de tratamiento para academias y menores; borrado y exportación.
- [ ] Prueba supervisada con datos ficticios y aceptación de los recorridos de todos los perfiles.
- [ ] Solo después, piloto con usuarios autorizados.

La instalación de Docker es una propuesta para mantener el coste y la operación sencillos. Si el proveedor usa otro sistema, se puede servir el build de producción y la API directamente con Node y PostgreSQL bajo el mismo origen HTTPS.
