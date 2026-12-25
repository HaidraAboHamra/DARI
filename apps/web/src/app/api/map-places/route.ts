import { config } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Same-origin copy of the map layers and places, for the page to retry or refresh from. */
export async function GET() {
  const res = await fetch(`${config.apiUrl}/map/places?city=${encodeURIComponent(config.city)}`, { cache: 'no-store' }).catch(() => null);
  if (!res?.ok) return new Response(null, { status: 502 });
  return new Response(res.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
