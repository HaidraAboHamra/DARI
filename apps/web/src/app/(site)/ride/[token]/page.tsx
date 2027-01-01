import type { RideShare } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicRide } from '@/components/rides/public-ride';
import { apiOrNull } from '@/lib/api';

export const metadata: Metadata = { title: 'تابع الرحلة', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** What the rider shares with family: the trip live on the map, no phone numbers. */
export default async function SharedRide({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ride = await apiOrNull<RideShare>(`/rides/share/${encodeURIComponent(token)}`, { authenticated: false });
  if (!ride) notFound();
  return <div className="mx-auto max-w-2xl"><PublicRide initial={ride} token={token} /></div>;
}
