'use client';

import type { CourierVehicle, DeliveryTaskType, GeoPoint } from '@dari/contracts';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { VEHICLE_GLYPH } from './courier-card';

const TripMap = dynamic(() => import('@/components/map/trip-map'), { ssr: false, loading: () => <p className="grid h-full place-items-center text-sm text-muted">نحمّل الخريطة…</p> });

/** Where the goods come from, where they go, and the courier between them. Hidden when nothing has a place yet. */
export function DeliveryMap({ type, from, to, mover, vehicle, className }: { type: DeliveryTaskType; from: GeoPoint | null; to: GeoPoint | null; mover: GeoPoint | null; vehicle: CourierVehicle | null; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || (!from && !to && !mover)) return null;
  const shop = type === 'merchant_to_citizen' || type === 'buy_for_me';
  return (
    <div className={`relative overflow-hidden bg-ivory ${className}`}>
      <TripMap
        from={from}
        to={to}
        mover={mover}
        marks={{ from: [shop ? '🏪' : '📦', shop ? 'المحل' : 'مكان الاستلام'], to: ['🏠', 'مكان التسليم'], mover: [VEHICLE_GLYPH[vehicle ?? 'moto'], 'المندوب'] }}
        onFail={() => setFailed(true)}
      />
    </div>
  );
}
