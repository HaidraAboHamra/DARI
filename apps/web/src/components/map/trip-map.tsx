'use client';

import type { GeoPoint } from '@dari/contracts';
import maplibregl, { type Map as MlMap, type Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createCityMap } from './guide/base-map';

/* Imports MapLibre: load it with next/dynamic only. */

export interface TripMapProps {
  from: GeoPoint | null;
  to: GeoPoint | null;
  /** Whoever is on the way. */
  mover: GeoPoint | null;
  /** Cars standing around, before one is called. */
  around?: GeoPoint[];
  marks: { from: [glyph: string, label: string]; to: [glyph: string, label: string]; mover: [glyph: string, label: string] };
  onFail?(): void;
}

const GLIDE_MS = 1200;

function badge(cls: string, [glyph, label]: [string, string]): HTMLDivElement {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', label);
  el.textContent = glyph;
  return el;
}

/** Two ends and someone moving between them, on the city's own map. The view keeps all of them inside. */
export default function TripMap({ from, to, mover, around, marks, onFail }: TripMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const rider = useRef<Marker | null>(null);
  const start = useRef({ from, to, mover, marks, onFail });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    const s = start.current;
    const ends = [s.from, s.to, s.mover].filter((p): p is GeoPoint => p !== null);
    let m: MlMap;
    try {
      m = createCityMap(box.current, ends[0] ? { center: ends[0], zoom: 14.5 } : undefined, true);
    } catch {
      s.onFail?.();
      return;
    }
    map.current = m;
    m.on('error', () => undefined);
    if (s.from) new maplibregl.Marker({ element: badge('trip-pt is-from', s.marks.from) }).setLngLat([s.from.lng, s.from.lat]).addTo(m);
    if (s.to) new maplibregl.Marker({ element: badge('trip-pt is-to', s.marks.to) }).setLngLat([s.to.lng, s.to.lat]).addTo(m);
    m.on('load', () => setReady(true));
    const resize = new ResizeObserver(() => m.resize());
    resize.observe(box.current);
    return () => {
      resize.disconnect();
      map.current = null;
      rider.current = null;
      m.remove();
    };
  }, []);

  // Everyone inside the frame: at first, and whenever the mover leaves it.
  const shown = mover !== null;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const pts = [start.current.from, start.current.to, mover].filter((p): p is GeoPoint => p !== null);
    if (!pts.length || (mover && rider.current && m.getBounds().contains([mover.lng, mover.lat]))) return;
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    m.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: Math.min(64, Math.round((box.current?.clientHeight ?? 400) / 6)), maxZoom: 16, duration: rider.current ? 600 : 0 },
    );
    // `shown` refits once when somebody appears on the road.
  }, [ready, shown, mover]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !around) return;
    const cars = around.map((p) => new maplibregl.Marker({ element: badge('trip-car', start.current.marks.mover) }).setLngLat([p.lng, p.lat]).addTo(m));
    return () => cars.forEach((c) => c.remove());
  }, [ready, around]);

  // The mover glides to where it was last seen.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (!mover) {
      rider.current?.remove();
      rider.current = null;
      return;
    }
    const pin = rider.current;
    if (!pin) {
      rider.current = new maplibregl.Marker({ element: badge('trip-mover', start.current.marks.mover) }).setLngLat([mover.lng, mover.lat]).addTo(m);
      return;
    }
    const a = pin.getLngLat();
    const t0 = performance.now();
    let frame = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / GLIDE_MS));
      pin.setLngLat([a.lng + (mover.lng - a.lng) * k, a.lat + (mover.lat - a.lat) * k]);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [mover, ready]);

  return <div ref={box} dir="ltr" style={{ position: 'absolute', inset: 0 }} role="region" aria-label="الخريطة" />;
}
