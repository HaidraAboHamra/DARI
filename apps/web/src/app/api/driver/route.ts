import type { DriverHome } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

/** The driver's screen, polled while they work. */
export async function GET() {
  return feed<DriverHome>('/driver');
}

/** Their phone's position: kept out of server actions, which would redraw the page each time. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return feed<{ online: boolean }>('/driver/ping', { method: 'POST', body });
}
