import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const cookieName = 'portfolio_access';
const ttl = 60 * 60 * 8;
function sign(value: string) {
  return createHmac('sha256', process.env.PORTFOLIO_SESSION_SECRET!).update(value).digest('hex');
}
function equal(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function configured() {
  return Boolean(process.env.PORTFOLIO_PASSWORD && (process.env.PORTFOLIO_SESSION_SECRET?.length ?? 0) >= 32);
}
export function passwordMatches(password: string) {
  return configured() && equal(sign(password), sign(process.env.PORTFOLIO_PASSWORD!));
}
export function newSession() {
  const expires = String(Math.floor(Date.now()/1000) + ttl);
  return expires + '.' + sign(expires + ':' + process.env.PORTFOLIO_PASSWORD);
}
export async function authorized() {
  if (!configured()) return false;
  const token = (await cookies()).get(cookieName)?.value ?? '';
  const [expires, signature, extra] = token.split('.');
  return !extra && /^\d+$/.test(expires) && Number(expires) > Date.now()/1000 &&
    Boolean(signature) && equal(signature, sign(expires + ':' + process.env.PORTFOLIO_PASSWORD));
}
export const sessionOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/', maxAge: ttl };
