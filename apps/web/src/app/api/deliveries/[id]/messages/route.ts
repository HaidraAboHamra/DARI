import type { ChatMessage } from '@dari/contracts';
import { feed } from '@/lib/feed';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return feed<ChatMessage[]>(`/deliveries/${encodeURIComponent((await params).id)}/messages`);
}
