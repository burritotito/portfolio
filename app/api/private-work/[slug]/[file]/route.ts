import { authorized } from '@/lib/portfolio-access';
import { projects } from '@/data/projects';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  if (!await authorized()) return new Response(null, { status: 401, headers });
  const { slug, file } = await params;
  if (!/^[a-z0-9-]+$/.test(slug) || !/^\d+\.(jpg|jpeg|png|webp)$/.test(file)) return new Response(null, { status: 404, headers });
  const project = projects.find(p => p.slug === slug && p.restricted);
  const url = '/api/private-work/' + slug + '/' + file;
  if (!project || ![project.cover, ...(project.images ?? [])].includes(url)) return new Response(null, { status: 404, headers });
  try {
    const bytes = await readFile(path.join(process.cwd(), 'private-work', slug, file));
    const ext = file.split('.').pop();
    return new Response(new Uint8Array(bytes), { headers: { ...headers, 'Content-Type': ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/' + ext } });
  } catch { return new Response(null, { status: 404, headers }); }
}
