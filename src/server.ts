import {buildApp} from './app.ts';
import {config} from './config.ts';
import {flushOutbox} from './mail.ts';
import {cleanup} from './services.ts';
import {pool} from './db.ts';

const app = await buildApp();
const timers = [setInterval(() => flushOutbox().catch(e => app.log.error({err: {message: e.message}}, 'outbox')), 10_000),
  setInterval(() => cleanup().catch(() => {}), 3_600_000)];
await app.listen({port: config.port, host: config.host});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { timers.forEach(clearInterval); await app.close(); await pool.end(); process.exit(0); });
