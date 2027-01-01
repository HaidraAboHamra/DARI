import type { DeliveryTrack } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

/** The shared link's position, polled every few seconds. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  return feed<DeliveryTrack>(`/track/${encodeURIComponent((await params).token)}`, { authenticated: false });
}
