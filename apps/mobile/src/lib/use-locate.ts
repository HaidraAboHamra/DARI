import type { GeoPoint } from '@dari/contracts';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from './haptics';

/**
 * Asks the phone where it is. `atOnce` asks when the screen opens, and only if the person allowed it
 * before; `asked` is then false.
 */
export function useLocate(onFound: (at: GeoPoint, asked: boolean) => void, atOnce = false) {
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });
  const look = useCallback(async (asked: boolean) => {
    const permission = await (asked ? Location.requestForegroundPermissionsAsync() : Location.getForegroundPermissionsAsync()).catch(() => null);
    if (!permission?.granted) return setState(asked ? 'failed' : 'idle');
    setState('asking');
    try {
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (asked) haptic.success();
      found.current({ lat: coords.latitude, lng: coords.longitude }, asked);
      setState('idle');
    } catch {
      setState(asked ? 'failed' : 'idle');
    }
  }, []);

  const first = useRef(atOnce);
  useEffect(() => {
    if (first.current) void look(false);
    first.current = false;
  }, [look]);
  return { state, locate: () => void look(true) };
}
