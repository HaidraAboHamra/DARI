import type { GeoPoint } from '@dari/contracts';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '@/lib/api';
import { allowRinging } from '@/lib/ring';

const PING_MS = 10_000;
const AWAKE = 'duty';
export type Gps = 'off' | 'asking' | 'on' | 'denied' | 'failed';

/**
 * A courier or a driver on duty: his phone tells Dari (at `path`) where he is while the app is open, and the screen stays on.
 * `sharing` is true while he is online or has something, or someone, with him.
 */
export function useDuty(path: '/courier/ping' | '/driver/ping', sharing: boolean, onPing: (online: boolean) => void) {
  const [gps, setGps] = useState<Gps>('off');
  const last = useRef<GeoPoint | null>(null);
  const told = useRef(onPing);
  useEffect(() => {
    told.current = onPing;
  });

  const send = useCallback(async (online?: true) => {
    if (!last.current) return;
    // A lost ping is followed by another in a few seconds.
    const answer = await api.post<{ online: boolean }>(path, { ...last.current, online }).catch(() => null);
    if (answer) told.current(answer.online);
  }, [path]);

  const start = useCallback(async () => {
    setGps('asking');
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) return setGps('denied');
      await allowRinging();
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      last.current = { lat: coords.latitude, lng: coords.longitude };
      setGps('on');
      await send(true);
    } catch {
      setGps('failed');
    }
  }, [send]);

  useEffect(() => {
    if (!sharing) return;
    let ended = false;
    let watch: Location.LocationSubscription | null = null;
    const follow = async () => {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) return setGps('denied');
      const started = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5_000, distanceInterval: 10 }, ({ coords }) => {
        const first = last.current === null;
        last.current = { lat: coords.latitude, lng: coords.longitude };
        setGps('on');
        if (first) void send();
      });
      if (ended) started.remove();
      else watch = started;
    };
    void follow().catch(() => setGps('failed'));
    void activateKeepAwakeAsync(AWAKE).catch(() => undefined);
    const timer = setInterval(() => void send(), PING_MS);
    // The phone sleeps in his pocket between two deliveries: say where he is as soon as he looks again.
    const back = AppState.addEventListener('change', (state) => void (state === 'active' && send()));
    return () => {
      ended = true;
      watch?.remove();
      clearInterval(timer);
      back.remove();
      void deactivateKeepAwake(AWAKE).catch(() => undefined);
    };
  }, [sharing, send]);

  return { gps, start };
}
