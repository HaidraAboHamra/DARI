import type { GeoPoint } from '@dari/contracts';
import { useState } from 'react';

/** Asks the phone where it is. Browsers refuse on plain http pages and when the visitor says no: both end in `failed`. */
export function useLocate(onFound: (at: GeoPoint) => void) {
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const locate = () => {
    if (!('geolocation' in navigator)) return setState('failed');
    setState('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onFound({ lat: p.coords.latitude, lng: p.coords.longitude });
        setState('idle');
      },
      () => setState('failed'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };
  return { state, locate };
}
