import type { RideQuote } from '@dari/contracts';
import { feed } from '@/lib/feed';

/** The price of a trip and the cars around, asked again while the rider decides. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return feed<RideQuote>('/rides/quote', { method: 'POST', body });
}
