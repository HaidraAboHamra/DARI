import type { DeliveryTask } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

/** A delivery as it moves, for whoever is waiting for it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return feed<DeliveryTask>(`/deliveries/${encodeURIComponent((await params).id)}`);
}
