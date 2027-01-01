'use client';

import type { GeoPoint } from '@dari/contracts';
import maplibregl, { type Map as MlMap, type Marker } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { createCityMap } from '@/components/map/guide/base-map';

/* Imports MapLibre: load it with next/dynamic only (pin-picker.tsx does). */

const LOAD_TIMEOUT_MS = 25_000;

/** Tap to place the pin, drag it to fine-tune. */
export default function PinMap({ point, onChange, onFail }: { point: GeoPoint | null; onChange(p: GeoPoint): void; onFail(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const latest = useRef({ point, onChange, onFail });
  useEffect(() => {
    latest.current = { point, onChange, onFail };
  });

  useEffect(() => {
    if (!box.current) return;
    const start = latest.current.point;
    let m: MlMap;
    try {
      m = createCityMap(box.current, start ? { center: start, zoom: 16.5 } : undefined, true);
    } catch {
      latest.current.onFail();
      return;
    }
    map.current = m;
    const timer = setTimeout(() => latest.current.onFail(), LOAD_TIMEOUT_MS);
    m.on('load', () => clearTimeout(timer));
    m.on('click', (e) => latest.current.onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    return () => {
      clearTimeout(timer);
      map.current = null;
      marker.current = null;
      m.remove();
    };
  }, []);

  const lat = point?.lat;
  const lng = point?.lng;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat === undefined || lng === undefined) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const pin = new maplibregl.Marker({ color: '#0B1424', scale: 1.3, draggable: true }).setLngLat([lng, lat]).addTo(m);
      pin.getElement().setAttribute('aria-label', 'دبوس المكان: اسحبه لتغيير الموقع');
      pin.on('dragend', () => {
        const at = pin.getLngLat();
        latest.current.onChange({ lat: at.lat, lng: at.lng });
      });
      marker.current = pin;
    } else marker.current.setLngLat([lng, lat]);
    if (!m.getBounds().contains([lng, lat])) m.jumpTo({ center: [lng, lat], zoom: 16.5 });
  }, [lat, lng]);

  return <div ref={box} dir="ltr" style={{ position: 'absolute', inset: 0 }} role="region" aria-label="خريطة لتحديد الموقع" />;
}
