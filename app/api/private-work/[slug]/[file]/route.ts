import { get } from '@vercel/blob';
import { projects } from '@/data/projects';
import { hasPortfolioAccess, privateHeaders } from '@/lib/portfolio-access';

const mediaTypes: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
};

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const headers = new Headers({ ...privateHeaders, 'X-Content-Type-Options': 'nosniff' });
  if (!await hasPortfolioAccess()) return new Response(null, { status: 401, headers });

  const { slug, file } = await params;
  const extension = file.match(/^\d+\.(jpg|jpeg|png|webp|mp4)$/i)?.[1]?.toLowerCase();
  const project = projects.find((entry) => entry.slug === slug && entry.privateMedia);
  if (!extension || !project?.privateMedia || ![project.cover, ...(project.privateMedia.gallery ?? [])].includes(file)) {
    return new Response(null, { status: 404, headers });
  }

  const range = request.headers.get('range');
  try {
    const blob = await get('private-work/' + slug + '/' + file, {
      access: 'private',
      abortSignal: request.signal,
      headers: range ? { Range: range } : undefined,
    });
    if (!blob?.stream) return new Response(null, { status: 404, headers });

    headers.set('Content-Type', mediaTypes[extension]);
    for (const name of ['Content-Length', 'Content-Range', 'Accept-Ranges']) {
      const value = blob.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(blob.stream, { status: headers.has('Content-Range') ? 206 : 200, headers });
  } catch {
    return new Response(null, { status: 502, headers });
  }
}
