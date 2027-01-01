import type { GeoPoint } from '../schemas/common';
import type { RidePlace } from '../schemas/rides';
import type { SavedAddress } from '../types-loyalty';
import type { Ride } from '../types-rides';
import { draftOf, type PlaceDraft } from './place-draft';
import { VEHICLE_TYPES, type VehicleType } from './rides';

/** What the driver reads when a place was only pointed at. */
const NAMELESS = { pickup: 'مكان محدّد على الخريطة', dropoff: 'وجهة محدّدة على الخريطة' } as const;

export const ridePlace = (d: PlaceDraft, end: keyof typeof NAMELESS): RidePlace => ({ text: d.text.trim().length >= 2 ? d.text.trim() : NAMELESS[end], location: d.location! });

/** Where this person went lately: each named place once, without the ones they already saved. */
export function recentPlaces(rides: readonly Ride[], saved: readonly SavedAddress[], max = 4): PlaceDraft[] {
  const known = new Set<string>([NAMELESS.dropoff, ...saved.map((a) => a.place.text)]);
  const places = new Map<string, PlaceDraft>();
  for (const { status, dropoff } of rides) if (status === 'completed' && !known.has(dropoff.text) && !places.has(dropoff.text)) places.set(dropoff.text, draftOf(dropoff));
  return [...places.values()].slice(0, max);
}

/** A trip being planned, as the app hands it to the map page of the website (after `#`, so it is never sent to a server). */
export interface RidePlanView {
  from: GeoPoint;
  to: GeoPoint;
  cars: GeoPoint[];
  vehicle: VehicleType;
}
const isPoint = (p: unknown): p is GeoPoint => typeof (p as GeoPoint)?.lat === 'number' && typeof (p as GeoPoint)?.lng === 'number';
export const RIDE_PLAN = {
  write: (plan: RidePlanView): string => `#${encodeURIComponent(JSON.stringify(plan))}`,
  read(hash: string): RidePlanView | null {
    try {
      const p = JSON.parse(decodeURIComponent(hash.slice(1))) as RidePlanView;
      return isPoint(p.from) && isPoint(p.to) && VEHICLE_TYPES.includes(p.vehicle) ? { ...p, cars: (p.cars ?? []).filter(isPoint) } : null;
    } catch {
      return null;
    }
  },
};
