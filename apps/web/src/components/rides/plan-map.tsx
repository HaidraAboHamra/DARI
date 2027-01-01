'use client';

import { RIDE_PLAN, type RidePlanView } from '@dari/contracts';
import { useMemo, useSyncExternalStore } from 'react';
import { RideMap } from './ride-map';

const onHash = (run: () => void) => {
  window.addEventListener('hashchange', run);
  return () => window.removeEventListener('hashchange', run);
};

/** The places come after `#`: they stay on the phone, and a new price moves the cars without loading the page again. */
export function PlanMap() {
  const hash = useSyncExternalStore(onHash, () => window.location.hash, () => '');
  const plan = useMemo<RidePlanView | null>(() => RIDE_PLAN.read(hash), [hash]);
  return plan && <RideMap from={plan.from} to={plan.to} around={plan.cars} vehicle={plan.vehicle} className="h-dvh" />;
}
