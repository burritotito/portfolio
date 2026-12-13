import { NextResponse } from 'next/server';
import { authorized, configured, passwordMatches, newSession, cookieName, sessionOptions } from '@/lib/portfolio-access';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET() {
  return NextResponse.json({ unlocked: await authorized() }, { headers });
}
export async function POST(request: Request) {
  if (!configured()) return NextResponse.json({ error: 'Private access is not configured.' }, { status: 503, headers });
  if (request.headers.get('origin') !== new URL(request.url).origin) return new NextResponse(null, { status: 403, headers });
  const body = await request.json().catch(() => null);
  if (typeof body?.password !== 'string' || body.password.length > 512 || !passwordMatches(body.password))
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401, headers });
  const response = NextResponse.json({ unlocked: true }, { headers });
  response.cookies.set(cookieName, newSession(), sessionOptions);
  return response;
}
export async function DELETE(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return new NextResponse(null, { status: 403, headers });
  const response = NextResponse.json({ unlocked: false }, { headers });
  response.cookies.set(cookieName, '', { ...sessionOptions, maxAge: 0 });
  return response;
}
