'use client';

import { isRideActive, RIDE_HEADLINE, RIDE_STAGE_LABEL, type RideShare, rideStage } from '@dari/contracts';
import { StageLine } from '@/components/ui/stage-line';
import { Eta } from '@/components/delivery/follow';
import { useLive } from '@/lib/use-live';
import { DriverCard } from './driver-card';
import { RideMap } from './ride-map';

const POLL_MS = 6_000;

/** What the shared link opens: the way and the time, and no phone number. `bare` is the map alone, for the app. */
export function PublicRide({ initial, token, bare = false }: { initial: RideShare; token: string; bare?: boolean }) {
  const { data: r } = useLive(initial, `/api/ride-share/${encodeURIComponent(token)}`, (d) => (isRideActive(d.status) ? POLL_MS : null));
  const map = (className: string) => <RideMap from={r.pickup.location} to={r.dropoff.location} car={r.driver?.location ?? null} vehicle={r.vehicleType} className={className} />;
  if (bare) return map('h-dvh');
  return (
    <div className="flex flex-col gap-4">
      <section className="card overflow-hidden" aria-live="polite">
        {isRideActive(r.status) && map('h-[50vh]')}
        <div className="flex flex-col gap-3 p-5">
          <div>
            <p className="text-sm text-gold-deep">رحلة {r.riderName}</p>
            <h1 className="font-display text-2xl font-bold text-navy">{r.status === 'in_progress' ? 'في الطريق إلى الوجهة' : r.status === 'completed' ? 'وصل بالسلامة' : RIDE_HEADLINE[r.status]}</h1>
            {r.status === 'in_progress' && !!r.etaMinutes && <Eta minutes={r.etaMinutes} />}
            <p className="text-sm text-muted">من <b className="text-navy">{r.pickup.text}</b> إلى <b className="text-navy">{r.dropoff.text}</b></p>
          </div>
          {isRideActive(r.status) && <StageLine labels={RIDE_STAGE_LABEL} at={rideStage(r.status)} />}
        </div>
      </section>
      {r.driver && <section className="card p-5"><DriverCard driver={r.driver} /></section>}
      <p className="text-center text-xs text-muted">يتحدّث الموقع كل بضع ثوانٍ، ويتوقف الرابط بعد ساعة من انتهاء الرحلة.</p>
    </div>
  );
}
