'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const PING_MS = 10_000;
export type Gps = 'off' | 'asking' | 'on' | 'denied' | 'failed';

/** Two short notes: an offer waits half a minute, and the phone may be on the handlebar. */
function useBell() {
  const audio = useRef<AudioContext | null>(null);
  /** Browsers allow sound only after a tap: call this from one. */
  const arm = useCallback(() => {
    audio.current ??= typeof AudioContext === 'undefined' ? null : new AudioContext();
    void audio.current?.resume();
  }, []);
  const ring = useCallback(() => {
    navigator.vibrate?.([300, 150, 300]);
    const a = audio.current;
    if (!a) return;
    [880, 1175].forEach((pitch, i) => {
      const tone = a.createOscillator();
      const volume = a.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.25, a.currentTime + i * 0.25);
      volume.gain.exponentialRampToValueAtTime(0.001, a.currentTime + i * 0.25 + 0.4);
      tone.connect(volume).connect(a.destination);
      tone.start(a.currentTime + i * 0.25);
      tone.stop(a.currentTime + i * 0.25 + 0.4);
    });
  }, []);
  return { arm, ring };
}

/**
 * A courier or a driver on duty: his phone tells Dari (at `url`) where he is while he works, and the screen stays awake.
 * `sharing` is true while he is online or has something, or someone, with him.
 */
export function useDuty(url: string, sharing: boolean, onPing: (online: boolean) => void) {
  const [gps, setGps] = useState<Gps>('off');
  const last = useRef<GeolocationPosition | null>(null);
  const bell = useBell();
  const told = useRef(onPing);
  useEffect(() => {
    told.current = onPing;
  });

  const send = useCallback(async (online?: true) => {
    const at = last.current;
    if (!at) return;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lat: at.coords.latitude, lng: at.coords.longitude, online }),
    }).catch(() => null);
    if (res?.ok) told.current(((await res.json()) as { online: boolean }).online);
  }, [url]);

  /** Starts his shift: needs a tap, for the location and for the bell. */
  const start = useCallback(() => {
    bell.arm();
    if (!('geolocation' in navigator)) return setGps('failed');
    setGps('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        last.current = p;
        setGps('on');
        void send(true);
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'failed'),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  }, [bell, send]);

  useEffect(() => {
    if (!sharing || !('geolocation' in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const first = last.current === null;
        last.current = p;
        setGps('on');
        if (first) void send();
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? 'denied' : 'failed'),
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    const timer = setInterval(() => void send(), PING_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [sharing, send]);

  // A screen that sleeps stops the location: keep it on, and take it back when he returns to the page.
  useEffect(() => {
    if (!sharing || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const hold = () => {
      if (document.visibilityState === 'visible') void navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => undefined);
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => undefined);
    };
  }, [sharing]);

  return { gps, start, ring: bell.ring };
}
