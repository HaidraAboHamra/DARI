import type { Ride } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

/** A ride as it moves, for whoever asked for it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return feed<Ride>(`/rides/${encodeURIComponent((await params).id)}`);
}
