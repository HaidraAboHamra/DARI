import { carName, type Ride, VEHICLE_LABEL } from '@dari/contracts';
import type { ReactNode } from 'react';
import { Stars } from '@/components/ui/primitives';
import { countText } from '@/lib/format';
import { RIDE_GLYPH } from './vehicle';

type Driver = Pick<NonNullable<Ride['driver']>, 'name' | 'vehicle'> & Partial<Pick<NonNullable<Ride['driver']>, 'photoUrl' | 'rating' | 'trips'>>;

/** Who is coming, and the car to look for: the plate is what the rider checks in the street. */
export function DriverCard({ driver: d, children }: { driver: Driver; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        {d.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.photoUrl} alt="صورة السيارة" className="h-16 w-20 shrink-0 rounded-2xl object-cover ring-2 ring-gold" />
        ) : (
          <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-2xl bg-navy text-3xl">{RIDE_GLYPH[d.vehicle.type]}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold text-navy">{d.name}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            {!!d.rating && <Stars value={d.rating} />}
            {!!d.trips && <span>{countText(d.trips, 'ride')}</span>}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ivory p-3">
        <p>
          <span className="block text-sm text-muted">{VEHICLE_LABEL[d.vehicle.type]}</span>
          <span className="font-bold text-navy">{carName(d.vehicle)}</span>
        </p>
        <p dir="ltr" aria-label={`رقم اللوحة ${d.vehicle.plate}`} className="rounded-lg border-2 border-navy bg-white px-3 py-1 font-sans text-xl font-bold tracking-wider text-navy">{d.vehicle.plate}</p>
      </div>
      {children}
    </div>
  );
}
