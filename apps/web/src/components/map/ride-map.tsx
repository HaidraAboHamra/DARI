'use client';

import type { GeoPoint, RideShare } from '@dari/contracts';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { dariMapStyle } from './map-style';

interface Props {
  initial: RideShare;
  /** Same-origin route polled for the driver's position. */
  pollUrl: string;
  height?: string;
}

const POLL_MS = 4000;

function dot(cls: string, label: string, glyph = ''): HTMLDivElement {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('aria-label', label);
  el.textContent = glyph;
  return el;
}

/**
 * A trip on the 3D city map: pickup (gold), destination (navy) and the driver's car moving
 * live. Used by the public share page and, embedded, by the app during a ride.
 */
export function RideMap({ initial, pollUrl, height = '100dvh' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const car = useRef<Marker | null>(null);
  const [ride, setRide] = useState(initial);
  const [ready, setReady] = useState(false);
  const live = !['completed', 'cancelled', 'no_drivers'].includes(ride.status);

  useEffect(() => {
    let disposed = false;
    let resize: ResizeObserver | null = null;
    void import('maplibre-gl').then((ml) => {
      if (disposed || !box.current) return;
      if (ml.getRTLTextPluginStatus() === 'unavailable') void ml.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', true);
      let m: MlMap;
      try {
        m = new ml.Map({ container: box.current, style: dariMapStyle(window.location.origin), center: [initial.pickup.location.lng, initial.pickup.location.lat], zoom: 14, attributionControl: { compact: true } });
      } catch {
        return;
      }
      m.on('error', () => undefined);
      map.current = m;
      new ml.Marker({ element: dot('ride-pt is-from', 'نقطة الانطلاق', 'أ') }).setLngLat([initial.pickup.location.lng, initial.pickup.location.lat]).addTo(m);
      new ml.Marker({ element: dot('ride-pt is-to', 'الوجهة', 'ب') }).setLngLat([initial.dropoff.location.lng, initial.dropoff.location.lat]).addTo(m);
      car.current = new ml.Marker({ element: dot('ride-car', 'السائق', '🚗') });
      m.on('load', () => {
        const pts: GeoPoint[] = [initial.pickup.location, initial.dropoff.location, ...(initial.driver?.location ? [initial.driver.location] : [])];
        const lats = pts.map((p) => p.lat);
        const lngs = pts.map((p) => p.lng);
        m.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: Math.min(70, Math.round((box.current?.clientHeight ?? 400) / 6)), maxZoom: 16.5, duration: 0 },
        );
        setReady(true);
      });
      resize = new ResizeObserver(() => m.resize());
      resize.observe(box.current);
    });
    return () => {
      disposed = true;
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // The map is created once; the car moves below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Move the car.
  useEffect(() => {
    const at = ride.driver?.location;
    if (!ready || !map.current || !car.current) return;
    if (!at) {
      car.current.remove();
      return;
    }
    car.current.setLngLat([at.lng, at.lat]).addTo(map.current);
  }, [ride, ready]);

  // Poll while the trip is live.
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      void fetch(pollUrl, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<RideShare>) : null))
        .then((next) => next && setRide(next))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [live, pollUrl]);

  return (
    <div style={{ position: 'relative', height, width: '100%' }}>
      <style>{`
        .ride-pt{width:30px;height:30px;border-radius:50%;border:3px solid #fff;box-shadow:0 4px 12px rgba(11,20,36,.3);display:grid;place-items:center;font:700 13px/1 system-ui;color:#fff}
        .ride-pt.is-from{background:#C9A24B}
        .ride-pt.is-to{background:#0B1424}
        .ride-car{width:38px;height:38px;border-radius:50%;background:#fff;border:3px solid #C9A24B;box-shadow:0 0 0 8px rgba(201,162,75,.25);display:grid;place-items:center;font-size:20px;transition:transform .9s linear}
      `}</style>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
    </div>
  );
}
