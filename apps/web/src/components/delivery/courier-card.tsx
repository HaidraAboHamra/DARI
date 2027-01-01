import { COURIER_VEHICLE_LABEL, type DeliveryCourier } from '@dari/contracts';
import type { ReactNode } from 'react';
import { Stars } from '@/components/ui/primitives';
import { countText } from '@/lib/format';

export const VEHICLE_GLYPH = { foot: '🚶', bicycle: '🚲', moto: '🛵', car: '🚗' } as const;

/** Who is bringing it. */
export function CourierCard({ courier: c, children }: { courier: DeliveryCourier; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        {c.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.photoUrl} alt="" className="size-14 shrink-0 rounded-full object-cover ring-2 ring-gold" />
        ) : (
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-navy text-2xl">{VEHICLE_GLYPH[c.vehicle ?? 'moto']}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-navy">{c.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {c.rating !== null && <Stars value={c.rating} />}
            {c.trips > 0 && <span>{countText(c.trips, 'delivery')}</span>}
            {c.vehicle && <span>{COURIER_VEHICLE_LABEL[c.vehicle]}</span>}
            {c.plate && <span>اللوحة <b dir="ltr" className="text-navy">{c.plate}</b></span>}
          </p>
        </div>
      </div>
      {children}
    </div>
  );
}
