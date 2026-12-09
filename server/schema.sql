-- Unespacio Aula: infraestructura privada, nunca para GitHub Pages.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS workspaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
 kind text NOT NULL CHECK(kind IN ('profesor','academia')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE,
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS memberships (
 user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('academy-admin','academy-teacher','private-teacher','student')),
 student_id uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS memberships_by_workspace ON memberships(workspace_id,role);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 csrf_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('student','group','topic','material','assignment','submission','lesson','notice')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,workspace_id)
);
CREATE INDEX IF NOT EXISTS records_workspace_kind ON records(workspace_id,kind);
CREATE TABLE IF NOT EXISTS private_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL,
 record_id uuid NOT NULL,
 file_name text NOT NULL,
 mime text NOT NULL,
 bytes bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(record_id,workspace_id) REFERENCES records(id,workspace_id) ON DELETE CASCADE,
 CHECK(octet_length(bytes)<=10485760)
);
CREATE INDEX IF NOT EXISTS files_record ON private_files(record_id);
CREATE TABLE IF NOT EXISTS invites (
 token_hash text PRIMARY KEY,
 workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('academy-teacher','student')),
 student_id uuid,
 expires_at timestamptz NOT NULL,
 used_at timestamptz,
 created_by uuid NOT NULL REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS invites_expiry ON invites(expires_at);
-- Migración 0.10: familias de solo lectura y registros comerciales mínimos.
ALTER TABLE memberships DROP CONSTRAINT IF EXISTS memberships_role_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK(role IN ('academy-admin','academy-teacher','private-teacher','student','family'));
ALTER TABLE invites DROP CONSTRAINT IF EXISTS invites_role_check;
ALTER TABLE invites ADD CONSTRAINT invites_role_check CHECK(role IN ('academy-teacher','student','family'));
ALTER TABLE records DROP CONSTRAINT IF EXISTS records_kind_check;
ALTER TABLE records ADD CONSTRAINT records_kind_check CHECK(kind IN ('student','group','topic','material','assignment','submission','lesson','notice','report','fee'));
COMMIT;
