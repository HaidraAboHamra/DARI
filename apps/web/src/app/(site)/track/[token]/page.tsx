import type { DeliveryTrack } from '@dari/contracts';
import type { Metadata } from 'next';
import { PublicTracker } from '@/components/delivery/public-tracker';
import { EmptyState } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';

export const metadata: Metadata = { title: 'تتبّع توصيلة', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Anyone with the link may follow the way, until a few hours after the handover. */
export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const track = await apiOrNull<DeliveryTrack>(`/track/${encodeURIComponent(token)}`, { authenticated: false });
  return (
    <div className="mx-auto max-w-2xl">
      {track ? <PublicTracker initial={track} token={token} /> : <EmptyState title="انتهى هذا الرابط" hint="يعمل رابط التتبع أثناء التوصيل وبعده بساعات قليلة." />}
    </div>
  );
}
