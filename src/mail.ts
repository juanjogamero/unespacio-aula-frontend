import nodemailer from 'nodemailer';
import {config} from './config.ts';
import {pool, type Db} from './db.ts';

/** Encola en la misma transacción que la acción (no se pierde ni se envía si la transacción falla). */
export async function queueMail(db: Db, to: string, subject: string, body: string) {
  await db.query('INSERT INTO email_outbox(to_email,subject,body) VALUES($1,$2,$3)', [to, subject, body]);
}

const transport = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;

/** Envía lo pendiente. Sin SMTP_URL (desarrollo) deja los mensajes en la bandeja de salida. */
export async function flushOutbox(): Promise<number> {
  if (!transport) return 0;
  const rows = (await pool.query('SELECT id,to_email,subject,body FROM email_outbox WHERE sent_at IS NULL AND attempts<5 ORDER BY id LIMIT 20')).rows;
  let sent = 0;
  for (const m of rows) {
    try {
      await transport.sendMail({from: config.mailFrom, to: m.to_email, subject: m.subject, text: m.body});
      await pool.query('UPDATE email_outbox SET sent_at=now(),attempts=attempts+1 WHERE id=$1', [m.id]);
      sent++;
    } catch (e) {
      await pool.query('UPDATE email_outbox SET attempts=attempts+1,last_error=$2 WHERE id=$1', [m.id, String((e as Error).message).slice(0, 200)]);
    }
  }
  return sent;
}
