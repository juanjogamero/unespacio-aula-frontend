const env = process.env;
export const config = {
  production: env.NODE_ENV === 'production',
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '127.0.0.1',
  databaseUrl: env.DATABASE_URL ?? 'postgres://aula_app:devapp@localhost:5432/aula_dev',
  publicUrl: (env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  trustProxy: env.TRUST_PROXY === '1',
  smtpUrl: env.SMTP_URL ?? '',
  mailFrom: env.MAIL_FROM ?? 'Unespacio Aula <no-reply@localhost>',
  authRateMax: Number(env.AUTH_RATE_MAX ?? 10),
  sessionDays: 14,
  inviteDays: 7,
  verifyHours: 48,
  resetMinutes: 60,
  maxLoginFailures: 5,
  lockMinutes: 15,
};
export const isSecure = config.publicUrl.startsWith('https://');
