import { NextResponse, type NextRequest } from 'next/server';
import {
  accessConfigured, cookieName, newSession, passwordMatches, privateHeaders, sessionOptions,
} from '@/lib/portfolio-access';

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const host = request.headers.get('host');
  return origin === request.nextUrl.origin || (host !== null && origin === request.nextUrl.protocol + '//' + host);
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403, headers: privateHeaders });
  if (!accessConfigured()) {
    return NextResponse.json({ error: 'Access is temporarily unavailable.' }, { status: 503, headers: privateHeaders });
  }

  const body = await request.json().catch(() => null);
  if (typeof body?.password !== 'string' || body.password.length > 512 || !passwordMatches(body.password)) {
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401, headers: privateHeaders });
  }

  const response = new NextResponse(null, { status: 204, headers: privateHeaders });
  response.cookies.set(cookieName, newSession(), sessionOptions);
  return response;
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse(null, { status: 403, headers: privateHeaders });

  const response = new NextResponse(null, { status: 204, headers: privateHeaders });
  response.cookies.set(cookieName, '', { ...sessionOptions, maxAge: 0 });
  return response;
}
