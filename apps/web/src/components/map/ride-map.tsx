'use client';

import type { RideShare } from '@dari/contracts';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const TripMap = dynamic(() => import('./trip-map'), { ssr: false });

interface Props {
  initial: RideShare;
  /** Same-origin route polled for the driver's position. */
  pollUrl: string;
  height?: string;
}

const POLL_MS = 4000;

/** A trip live on the city map. Used by the public share page and, embedded, by the app during a ride. */
export function RideMap({ initial, pollUrl, height = '100dvh' }: Props) {
  const [ride, setRide] = useState(initial);
  const live = !['completed', 'cancelled', 'no_drivers'].includes(ride.status);

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      void fetch(pollUrl, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<RideShare>) : null))
        .then((next) => next && setRide(next))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [live, pollUrl]);

  return (
    <div style={{ position: 'relative', height, width: '100%' }}>
      <TripMap
        from={initial.pickup.location}
        to={initial.dropoff.location}
        mover={ride.driver?.location ?? null}
        marks={{ from: ['أ', 'نقطة الانطلاق'], to: ['ب', 'الوجهة'], mover: ['🚗', 'السائق'] }}
      />
    </div>
  );
}
