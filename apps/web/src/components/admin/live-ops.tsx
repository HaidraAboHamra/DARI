'use client';

import { COURIER_VEHICLE_LABEL, type LiveAlert, type LiveOps } from '@dari/contracts';
import type { GeoJSONSource, Map as MlMap, MapGeoJSONFeature } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dariMapStyle } from '@/components/map/map-style';

const POLL_MS = 10_000;
/** Salamiyah: where the map opens before the first fix. */
const CITY = { lat: 35.0115, lng: 37.0531 };

type Layer = 'available' | 'busy' | 'couriers' | 'rides' | 'deliveries';
const LAYERS: { id: Layer; label: string; color: string }[] = [
  { id: 'available', label: 'سائق متاح', color: '#2F7D5B' },
  { id: 'busy', label: 'سائق في مشوار', color: '#C9A24B' },
  { id: 'couriers', label: 'مندوب', color: '#2B6CB0' },
  { id: 'rides', label: 'مشوار (نقطة الانطلاق)', color: '#0B1424' },
  { id: 'deliveries', label: 'توصيل طلب', color: '#C4553D' },
];
const ALERT_TONE: Record<LiveAlert['kind'], string> = {
  sos: 'bg-danger text-white',
  delayed: 'bg-danger/10 text-danger',
  pending: 'bg-champagne/50 text-navy',
  unassigned: 'bg-champagne/50 text-navy',
  searching: 'bg-ivory text-navy',
};

interface Props {
  initial: LiveOps;
}

interface Feature {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: { layer: Layer; title: string; sub: string; href: string; key: string };
}
interface Collection {
  type: 'FeatureCollection';
  features: Feature[];
}

function features(d: LiveOps, q: string): Collection {
  const match = (...s: (string | null | undefined)[]) => !q || s.some((x) => x?.toLowerCase().includes(q));
  const out: Feature[] = [];
  for (const x of d.drivers) {
    if (!match(x.name, x.phone, x.plate)) continue;
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [x.lng, x.lat] }, properties: { layer: x.busy ? 'busy' : 'available', title: x.name ?? x.phone, sub: `${x.plate} · ${x.busy ? 'في مشوار' : 'متاح'}`, href: `/admin/customers/${x.id}`, key: x.id } });
  }
  for (const c of d.couriers) {
    if (!match(c.name, c.phone)) continue;
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [c.lng, c.lat] }, properties: { layer: 'couriers', title: c.name ?? c.phone, sub: `مندوب · ${COURIER_VEHICLE_LABEL[c.vehicle]} · ${c.active ? `معه ${c.active}` : 'متاح'}`, href: '/admin/couriers', key: c.id } });
  }
  for (const r of d.rides) {
    if (!match(r.rider, r.driver, r.pickup.text)) continue;
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.pickup.lng, r.pickup.lat] }, properties: { layer: 'rides', title: `${r.sos ? '🚨 ' : ''}${r.rider} ← ${r.dropoff.text}`, sub: `${r.driver ?? 'يبحث عن سائق'} · ${r.minutes} د`, href: '/admin/rides', key: r.id } });
  }
  for (const t of d.deliveries) {
    const p = t.status === 'picked_up' ? (t.dropoff ?? t.pickup) : (t.pickup ?? t.dropoff);
    if (!p || !match(t.number, t.business, t.courier)) continue;
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { layer: 'deliveries', title: [t.number, t.business].filter(Boolean).join(' · '), sub: `${t.courier ?? 'بلا مندوب'} · ${t.minutes} د${t.delayed ? ' · متأخر' : ''}`, href: t.orderId ? `/admin/orders/${t.orderId}` : '/admin/deliveries', key: t.id } });
  }
  return { type: 'FeatureCollection', features: out };
}

/**
 * The operations desk. Points are drawn as GeoJSON circle layers (GPU, not DOM markers), so the
 * map stays smooth with thousands of drivers; the feed refreshes every few seconds.
 */
export function LiveOpsBoard({ initial }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [data, setData] = useState(initial);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [hidden, setHidden] = useState<Set<Layer>>(new Set());
  const [picked, setPicked] = useState<Feature['properties'] | null>(null);
  const [ready, setReady] = useState(false);
  const fc = useMemo(() => features(data, q.trim().toLowerCase()), [data, q]);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/admin/live/data', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      setData((await r.json()) as LiveOps);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => {
    let disposed = false;
    void import('maplibre-gl').then((ml) => {
      if (disposed || !box.current) return;
      if (ml.getRTLTextPluginStatus() === 'unavailable') void ml.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', true);
      let m: MlMap;
      try {
        m = new ml.Map({ container: box.current, style: dariMapStyle(window.location.origin), center: [CITY.lng, CITY.lat], zoom: 13, attributionControl: { compact: true } });
      } catch {
        return;
      }
      m.on('error', () => undefined);
      map.current = m;
      m.on('load', () => {
        m.addSource('ops', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        for (const l of LAYERS) {
          m.addLayer({
            id: `ops-${l.id}`,
            type: 'circle',
            source: 'ops',
            filter: ['==', ['get', 'layer'], l.id],
            paint: { 'circle-color': l.color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4, 16, 9], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 },
          });
          m.on('click', `ops-${l.id}`, (e) => {
            const f = e.features?.[0] as MapGeoJSONFeature | undefined;
            if (f) setPicked(f.properties as Feature['properties']);
          });
          m.on('mouseenter', `ops-${l.id}`, () => (m.getCanvas().style.cursor = 'pointer'));
          m.on('mouseleave', `ops-${l.id}`, () => (m.getCanvas().style.cursor = ''));
        }
        setReady(true);
      });
    });
    return () => {
      disposed = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Push data and layer visibility to the map whenever they change.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    (m.getSource('ops') as GeoJSONSource | undefined)?.setData(fc);
    for (const l of LAYERS) if (m.getLayer(`ops-${l.id}`)) m.setLayoutProperty(`ops-${l.id}`, 'visibility', hidden.has(l.id) ? 'none' : 'visible');
  }, [fc, hidden, ready]);

  const fit = () => {
    const pts = fc.features.map((f) => f.geometry.coordinates);
    if (!map.current || !pts.length) return;
    const lngs = pts.map((p) => p[0]);
    const lats = pts.map((p) => p[1]);
    map.current.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 60, maxZoom: 15, duration: 700 });
  };

  const c = data.counts;
  const stats: [string, number, boolean?][] = [
    ['سائق متصل', c.driversOnline],
    ['مندوب متصل', c.couriersOnline],
    ['مشوار جارٍ', c.ridesActive],
    ['يبحث عن سائق', c.ridesSearching, c.ridesSearching > 0],
    ['توصيل جارٍ', c.ordersActive],
    ['بلا مندوب', c.deliveriesUnassigned, c.deliveriesUnassigned > 0],
    ['طلب متأخر', c.ordersDelayed, c.ordersDelayed > 0],
    ['استغاثة', c.sos, c.sos > 0],
  ];

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-4 gap-2 lg:grid-cols-8">
        {stats.map(([label, n, warn]) => (
          <li key={label} className={`card flex flex-col p-3 ${warn ? 'ring-1 ring-danger/40' : ''}`}>
            <span className={`font-display text-2xl font-bold tabular-nums ${warn ? 'text-danger' : 'text-navy'}`}>{n.toLocaleString('ar-SY')}</span>
            <span className="text-xs text-muted">{label}</span>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <div className="card relative overflow-hidden p-0">
          <div ref={box} className="h-[65vh] min-h-[420px] w-full" aria-label="خريطة العمليات الحية" role="region" />
          <div className="absolute inset-x-3 top-3 flex flex-wrap gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ابحث: سائق، لوحة، رقم طلب، متجر"
              aria-label="بحث على الخريطة"
              className="h-10 min-w-56 flex-1 rounded-full border border-sand bg-white/95 px-4 text-sm shadow"
            />
            <button type="button" onClick={fit} className="h-10 rounded-full bg-navy px-4 text-sm font-semibold text-ivory shadow">
              أظهر الكل
            </button>
          </div>
          <div className="absolute bottom-3 end-3 flex max-w-[70%] flex-wrap justify-end gap-1.5">
            {LAYERS.map((l) => {
              const off = hidden.has(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={!off}
                  onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })}
                  className={`flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold shadow ${off ? 'opacity-50' : ''}`}
                >
                  <span className="size-2.5 rounded-full" style={{ background: l.color }} aria-hidden />
                  {l.label}
                </button>
              );
            })}
          </div>
          {picked && (
            <div className="absolute end-3 top-16 w-64 rounded-2xl bg-white p-4 shadow-lg" role="dialog" aria-label={picked.title}>
              <button type="button" onClick={() => setPicked(null)} className="absolute end-3 top-2 text-muted" aria-label="إغلاق">×</button>
              <p className="pe-4 font-bold text-navy">{picked.title}</p>
              <p className="text-sm text-muted">{picked.sub}</p>
              <Link href={picked.href} className="mt-2 inline-block text-sm font-semibold text-gold-deep">التفاصيل ‹</Link>
            </div>
          )}
        </div>

        <aside className="card flex max-h-[65vh] min-h-[420px] flex-col gap-3 overflow-hidden p-4" aria-label="ما يحتاج تدخلاً">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-navy">يحتاج تدخلاً</h2>
            <span className={`flex items-center gap-1.5 text-xs ${error ? 'text-danger' : 'text-muted'}`}>
              <span className={`size-2 rounded-full ${error ? 'bg-danger' : 'animate-pulse bg-success'}`} aria-hidden />
              {error ? 'انقطع التحديث' : `تحديث ${new Date(data.at).toLocaleTimeString('ar-SY', { timeStyle: 'short' })}`}
            </span>
          </div>
          {data.alerts.length === 0 ? (
            <p className="m-auto text-center text-sm text-muted">كل شيء يسير كما يجب 👌</p>
          ) : (
            <ul className="flex flex-col gap-2 overflow-y-auto">
              {data.alerts.map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className={`block rounded-xl px-3 py-2 text-sm font-semibold ${ALERT_TONE[a.kind]}`}>
                    {a.text}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
