import type { DeliveryTrack } from '@dari/contracts';
import type { Metadata } from 'next';
import { PublicTracker } from '@/components/delivery/public-tracker';
import { api } from '@/lib/api';

export const metadata: Metadata = { title: 'تتبّع توصيلة', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** The delivery's map alone, for the app (WebView): `?token=<tracking token>`. */
export default async function EmbeddedTrack({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  const track = await api<DeliveryTrack>(`/track/${encodeURIComponent(token)}`, { authenticated: false }).catch(() => null);
  if (!track) return <main className="fixed inset-0 grid place-items-center bg-ivory text-navy">انتهى التتبع</main>;
  return <main className="fixed inset-0"><PublicTracker initial={track} token={token} bare /></main>;
}
