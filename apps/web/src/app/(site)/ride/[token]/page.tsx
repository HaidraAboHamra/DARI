import { RIDE_STATUS_LABEL, type RideShare, VEHICLE_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RideMap } from '@/components/map/ride-map';
import { apiOrNull } from '@/lib/api';

export const metadata: Metadata = { title: 'تتبّع رحلة داري GO', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** What the rider shares with family: the trip live on the map, no phone numbers. */
export default async function SharedRide({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ride = await apiOrNull<RideShare>(`/rides/share/${encodeURIComponent(token)}`, { authenticated: false });
  if (!ride) notFound();
  const v = ride.driver?.vehicle;
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <section className="rounded-3xl bg-[#0B1424] p-5 text-[#F6F0E0]">
        <p className="text-sm text-[#EBD596]">داري GO · رحلة {ride.riderName}</p>
        <h1 className="mt-1 text-2xl font-bold">{RIDE_STATUS_LABEL[ride.status]}</h1>
        <p className="mt-2 text-sm opacity-90">
          من <b>{ride.pickup.text}</b> إلى <b>{ride.dropoff.text}</b>
        </p>
        {v && (
          <p className="mt-3 rounded-2xl bg-white/10 px-3 py-2 text-sm">
            {ride.driver!.name} · {VEHICLE_LABEL[v.type]} {v.make} {v.model} {v.color} · اللوحة <b dir="ltr">{v.plate}</b>
          </p>
        )}
      </section>
      <div className="overflow-hidden rounded-3xl border border-[#EBD596]">
        <RideMap initial={ride} pollUrl={`/api/ride-share/${encodeURIComponent(token)}`} height="60vh" />
      </div>
      <p className="text-center text-xs text-neutral-500">يتحدّث الموقع كل بضع ثوانٍ، ويتوقف الرابط بعد ساعة من انتهاء الرحلة.</p>
    </div>
  );
}
