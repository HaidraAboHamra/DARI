import type { GeoPoint } from '@dari/contracts';
import { useEffect, useRef, useState } from 'react';

/**
 * Asks the phone where it is. Browsers refuse on plain http pages and when the visitor says no: both end in `failed`.
 * `atOnce` asks when the page opens, and only if the visitor allowed it before; `asked` is then false.
 */
export function useLocate(onFound: (at: GeoPoint, asked: boolean) => void, atOnce = false) {
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });
  const look = (asked: boolean) => {
    if (!('geolocation' in navigator)) return setState('failed');
    setState('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        found.current({ lat: p.coords.latitude, lng: p.coords.longitude }, asked);
        setState('idle');
      },
      () => setState(asked ? 'failed' : 'idle'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const first = useRef(atOnce ? look : null);
  useEffect(() => {
    if (!first.current) return;
    void navigator.permissions?.query({ name: 'geolocation' }).then(
      (p) => {
        if (p.state === 'granted') first.current?.(false);
        first.current = null;
      },
      () => undefined,
    );
  }, []);
  return { state, locate: () => look(true) };
}
