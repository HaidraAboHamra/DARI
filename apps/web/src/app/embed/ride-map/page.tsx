import type { RideShare } from '@dari/contracts';
import type { Metadata } from 'next';
import { RideMap } from '@/components/map/ride-map';
import { api } from '@/lib/api';

export const metadata: Metadata = { title: 'رحلة داري GO', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Full-screen live trip map for the app (WebView): `?token=<share token>`. */
export default async function EmbeddedRideMap({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  const ride = await api<RideShare>(`/rides/share/${encodeURIComponent(token)}`).catch(() => null);
  if (!ride) return <main className="fixed inset-0 grid place-items-center bg-[#F6F0E0] text-[#0B1424]">انتهت الرحلة</main>;
  return (
    <main className="fixed inset-0">
      <RideMap initial={ride} pollUrl={`/api/ride-share/${encodeURIComponent(token)}`} />
    </main>
  );
}
