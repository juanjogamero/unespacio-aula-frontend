import {randomBytes, createHash, timingSafeEqual} from 'node:crypto';
import {hash, verify} from '@node-rs/argon2';

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const ARGON = {memoryCost: 19456, timeCost: 2, parallelism: 1}; // OWASP: argon2id m=19MiB, t=2, p=1
export const hashPassword = (pw: string) => hash(pw, {...ARGON, algorithm: 2});
export const verifyPassword = (h: string, pw: string) => verify(h, pw).catch(() => false);
// Hash ficticio para igualar tiempos cuando el usuario no existe.
export const DUMMY_HASH = await hashPassword('dummy-password-for-timing');

const COMMON = new Set(['password123', '1234567890', 'qwertyuiop', 'contraseña1', 'contrasena123', '123456789012', 'passwordpassword', 'unespacio123']);
export function passwordProblem(pw: string, email = ''): string | null {
  if (pw.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (pw.length > 200) return 'La contraseña es demasiado larga.';
  if (COMMON.has(pw.toLowerCase()) || /^(.)\1+$/.test(pw)) return 'Esa contraseña es demasiado fácil de adivinar.';
  const local = email.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && pw.toLowerCase().includes(local)) return 'La contraseña no debe contener tu correo.';
  return null;
}
export const normEmail = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(e);
export const cleanText = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
