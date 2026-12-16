-- Fase 1: cuentas, espacios, pertenencias, invitaciones, alumnos mínimos y auditoría.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE FUNCTION app_ws() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;
CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION app_invite() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.invite_hash', true), '') $$;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE CHECK (length(email) BETWEEN 5 AND 254),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  terms_accepted_at timestamptz NOT NULL,
  failed_logins int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE auth_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_user ON auth_tokens(user_id, purpose);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid,
  csrf_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  kind text NOT NULL CHECK (kind IN ('private','academy')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, kind)
);

CREATE TABLE students (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  level text CHECK (level IS NULL OR length(level) <= 60),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (id, workspace_id)
);
CREATE INDEX students_ws ON students(workspace_id, full_name);

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  workspace_kind text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('private_teacher','academy_admin','academy_teacher','student','family')),
  student_id uuid,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (workspace_id, user_id),
  FOREIGN KEY (workspace_id, workspace_kind) REFERENCES workspaces(id, kind) ON DELETE CASCADE,
  FOREIGN KEY (student_id, workspace_id) REFERENCES students(id, workspace_id) ON DELETE CASCADE,
  CHECK ((role IN ('student','family')) = (student_id IS NOT NULL)),
  CHECK ((workspace_kind = 'private' AND role IN ('private_teacher','student','family'))
      OR (workspace_kind = 'academy' AND role IN ('academy_admin','academy_teacher','student','family')))
);
CREATE UNIQUE INDEX one_private_teacher ON memberships(workspace_id) WHERE role = 'private_teacher' AND status = 'active';
CREATE INDEX memberships_user ON memberships(user_id) WHERE status = 'active';
-- MVP: un acceso de alumno y un acceso familiar activos por alumno.
CREATE UNIQUE INDEX one_student_login ON memberships(student_id) WHERE role = 'student' AND status = 'active';
CREATE UNIQUE INDEX one_family_login ON memberships(student_id) WHERE role = 'family' AND status = 'active';

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  workspace_kind text NOT NULL,
  email citext NOT NULL CHECK (length(email) BETWEEN 5 AND 254),
  role text NOT NULL CHECK (role IN ('academy_teacher','student','family')),
  student_id uuid,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, workspace_kind) REFERENCES workspaces(id, kind) ON DELETE CASCADE,
  FOREIGN KEY (student_id, workspace_id) REFERENCES students(id, workspace_id) ON DELETE CASCADE,
  CHECK ((role IN ('student','family')) = (student_id IS NOT NULL)),
  CHECK (role <> 'academy_teacher' OR workspace_kind = 'academy')
);
CREATE INDEX invitations_ws ON invitations(workspace_id, created_at DESC);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  workspace_id uuid,
  actor_user_id uuid,
  action text NOT NULL,
  target_type text,
  target_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_ws ON audit_log(workspace_id, created_at DESC);

CREATE TABLE email_outbox (
  id bigserial PRIMARY KEY,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  last_error text
);

-- ===== Row-Level Security (segunda barrera de aislamiento) =====
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY; ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY; ALTER TABLE students FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY; ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY; ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

CREATE POLICY ws_sel ON workspaces FOR SELECT USING (
  id = app_ws() OR id IN (SELECT workspace_id FROM memberships WHERE user_id = app_user() AND status = 'active'));
CREATE POLICY ws_ins ON workspaces FOR INSERT WITH CHECK (id = app_ws());
CREATE POLICY ws_upd ON workspaces FOR UPDATE USING (id = app_ws()) WITH CHECK (id = app_ws());

CREATE POLICY st_all ON students FOR ALL USING (workspace_id = app_ws()) WITH CHECK (workspace_id = app_ws());

CREATE POLICY mb_sel ON memberships FOR SELECT USING (workspace_id = app_ws() OR user_id = app_user());
CREATE POLICY mb_ins ON memberships FOR INSERT WITH CHECK (workspace_id = app_ws());
CREATE POLICY mb_upd ON memberships FOR UPDATE USING (workspace_id = app_ws()) WITH CHECK (workspace_id = app_ws());

CREATE POLICY inv_sel ON invitations FOR SELECT USING (workspace_id = app_ws() OR token_hash = app_invite());
CREATE POLICY inv_ins ON invitations FOR INSERT WITH CHECK (workspace_id = app_ws());
CREATE POLICY inv_upd ON invitations FOR UPDATE USING (workspace_id = app_ws() OR token_hash = app_invite())
  WITH CHECK (workspace_id = app_ws() OR token_hash = app_invite());

CREATE POLICY au_sel ON audit_log FOR SELECT USING (workspace_id = app_ws());
CREATE POLICY au_ins ON audit_log FOR INSERT WITH CHECK (workspace_id IS NULL OR workspace_id = app_ws());

-- ===== Privilegios del rol de aplicación (sin BYPASSRLS, sin DDL) =====
GRANT USAGE ON SCHEMA public TO aula_app;
GRANT SELECT, INSERT, UPDATE ON users, workspaces, memberships, invitations, students TO aula_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, auth_tokens TO aula_app;
GRANT SELECT, INSERT ON audit_log TO aula_app;
GRANT SELECT, INSERT, UPDATE ON email_outbox TO aula_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO aula_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO aula_app;
