import type { CourierHome } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

/** The courier's screen, polled while he works. */
export async function GET() {
  return feed<CourierHome>('/courier');
}

/** His phone's position: kept out of server actions, which would redraw the page each time. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return feed<{ online: boolean }>('/courier/ping', { method: 'POST', body });
}
