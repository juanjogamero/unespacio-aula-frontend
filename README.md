# Unespacio Aula

Plataforma educativa SaaS para profesores particulares y academias pequeñas. Estado: **Fase 1 (base segura)**. Ver `docs/`.

## Requisitos
Node 22+, PostgreSQL 16+ (con permiso para crear extensiones `citext` y `pgcrypto`).

## Desarrollo
```bash
npm install
# 1) base de datos y rol propietario (una vez)
createdb aula_dev
# 2) migraciones (crean también el rol sin privilegios `aula_app`)
MIGRATION_DATABASE_URL=postgres://propietario:clave@localhost/aula_dev APP_DB_PASSWORD=devapp npm run migrate
# 3) arrancar
DATABASE_URL=postgres://aula_app:devapp@localhost/aula_dev npm run dev   # http://localhost:3000
```
Sin `SMTP_URL` los correos quedan en la tabla `email_outbox` (útil en desarrollo).

## Pruebas
`npm test` (necesita un PostgreSQL con un rol propietario; ver `TEST_OWNER_URL` en `tests/helpers.ts`; crea y borra la base `aula_test`).

## Despliegue de referencia
`compose.yaml` (app + PostgreSQL + Caddy con HTTPS). Copia `.env.example` a `.env`, rellénalo y ejecuta `docker compose up -d --build`. **Sin verificar aún en un servidor real.**
Actualizar: `git pull && docker compose up -d --build` (las migraciones se aplican solas).

## Seguridad en una frase
Dos barreras de aislamiento entre espacios: comprobaciones en servidor (`src/policy.ts`) y Row-Level Security en PostgreSQL con un rol de aplicación sin `BYPASSRLS`.
