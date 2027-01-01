'use client';

import type { GeoPoint, VehicleType } from '@dari/contracts';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { RIDE_GLYPH } from './vehicle';

const TripMap = dynamic(() => import('@/components/map/trip-map'), { ssr: false, loading: () => <p className="grid h-full place-items-center text-sm text-muted">نحمّل الخريطة…</p> });

/** From where to where, and the car: on its way, or the ones standing around before the order. */
export function RideMap({ from, to, car = null, around, vehicle, className }: { from: GeoPoint; to: GeoPoint; car?: GeoPoint | null; around?: GeoPoint[]; vehicle: VehicleType; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className={`relative overflow-hidden bg-ivory ${className}`}>
      <TripMap
        // The two ends are drawn once: another trip is another map.
        key={`${from.lat},${from.lng}|${to.lat},${to.lng}|${vehicle}`}
        from={from}
        to={to}
        mover={car}
        around={around}
        marks={{ from: ['أ', 'مكان الانطلاق'], to: ['ب', 'الوجهة'], mover: [RIDE_GLYPH[vehicle], 'السيارة'] }}
        onFail={() => setFailed(true)}
      />
    </div>
  );
}
