import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export const cookieName = 'portfolio_access';
const sessionSeconds = 8 * 60 * 60;

export function accessConfigured() {
  return (process.env.PORTFOLIO_PASSWORD?.length ?? 0) >= 24
    && (process.env.PORTFOLIO_SESSION_SECRET?.length ?? 0) >= 32;
}

function sign(value: string) {
  return createHmac('sha256', process.env.PORTFOLIO_SESSION_SECRET!).update(value).digest('hex');
}

function equal(a: string, b: string) {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && timingSafeEqual(first, second);
}

export function passwordMatches(password: string) {
  return accessConfigured() && equal(sign(password), sign(process.env.PORTFOLIO_PASSWORD!));
}

function signSession(expires: string) {
  return sign('session:' + expires + ':' + process.env.PORTFOLIO_PASSWORD);
}

export function newSession() {
  const expires = String(Math.floor(Date.now() / 1000) + sessionSeconds);
  return expires + '.' + signSession(expires);
}

export async function hasPortfolioAccess() {
  if (!accessConfigured()) return false;
  const token = (await cookies()).get(cookieName)?.value ?? '';
  const [expires, signature, extra] = token.split('.');
  return extra === undefined
    && /^\d+$/.test(expires)
    && Number(expires) > Date.now() / 1000
    && Boolean(signature)
    && equal(signature, signSession(expires));
}

export const sessionOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: sessionSeconds,
};

export const privateHeaders = { 'Cache-Control': 'private, no-store' };
