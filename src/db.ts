import pg from 'pg';
import {config} from './config.ts';

export const pool = new pg.Pool({connectionString: config.databaseUrl, max: 10});
export type Db = pg.PoolClient;
export interface TxCtx { userId?: string | null; workspaceId?: string | null; inviteHash?: string | null }

/** Ejecuta fn en una transacción con el contexto de aislamiento (RLS) fijado solo para esa transacción. */
export async function tx<T>(ctx: TxCtx, fn: (db: Db) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      "SELECT set_config('app.user_id',$1,true), set_config('app.workspace_id',$2,true), set_config('app.invite_hash',$3,true)",
      [ctx.userId ?? '', ctx.workspaceId ?? '', ctx.inviteHash ?? '']);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { c.release(); }
}

export async function audit(db: Db, workspaceId: string | null, actor: string | null, action: string, targetType?: string, targetId?: string) {
  await db.query('INSERT INTO audit_log(workspace_id,actor_user_id,action,target_type,target_id) VALUES($1,$2,$3,$4,$5)',
    [workspaceId, actor, action, targetType ?? null, targetId ?? null]);
}
