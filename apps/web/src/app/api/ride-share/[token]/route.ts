import { config } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Same-origin live trip data for the shared ride map (polled every few seconds). */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const res = await fetch(`${config.apiUrl}/rides/share/${encodeURIComponent(token)}`, { cache: 'no-store' }).catch(() => null);
  if (!res) return new Response(null, { status: 502 });
  return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
