'use client';

import { type GeoPoint, type MapLayers, normalizeArabic, VERTICAL_META, type Vertical } from '@dari/contracts';
import type { Map as MlMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { eventWhen, money, timeAgo } from '@/lib/format';
import { dariMapStyle } from './map-style';

type Kind = 'food' | 'shopping' | 'services' | 'health' | 'more' | 'events' | 'property' | 'news';
interface Pin {
  key: string;
  kind: Kind;
  lat: number;
  lng: number;
  color: string;
  glyph: string;
  title: string;
  subtitle: string;
  href: string;
  /** Pulsing ring: an event happening now, or news from the last 24 hours. */
  live: boolean;
  dim: boolean;
  /** Public business phone (the «اتصال» button). */
  phone?: string | null;
}

const FILTERS: { id: Kind | 'all'; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'food', label: 'طعام' },
  { id: 'shopping', label: 'تسوق' },
  { id: 'services', label: 'خدمات' },
  { id: 'health', label: 'صحة' },
  { id: 'events', label: 'فعاليات' },
  { id: 'property', label: 'عقارات' },
  { id: 'news', label: 'أخبار' },
];

/** 24×24 line glyphs drawn inside the pins. */
const GLYPHS: Record<string, string> = {
  food: 'M8 3v7M6 3v4a2 2 0 0 0 4 0V3M8 10v11M17 21V3c-2 1.5-3 4-3 7v3h3',
  shopping: 'M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0',
  services: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.5-.5-.5-2.5z',
  health: 'M12 5v14M5 12h14',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  events: 'M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z',
  property: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  news: 'M5 5h11v14H6a1 1 0 0 1-1-1zM16 9h3v9a1 1 0 0 1-2 0M8 9h5M8 12h5M8 15h3',
};
const KIND_OF: Partial<Record<Vertical, Kind>> = { food: 'food', shopping: 'shopping', services: 'services', health: 'health' };

function pinsOf(layers: MapLayers): Pin[] {
  return [
    ...layers.businesses.map<Pin>((b) => {
      const kind = KIND_OF[b.vertical] ?? 'more';
      return {
        key: `b:${b.id}`,
        kind,
        lat: b.lat,
        lng: b.lng,
        color: VERTICAL_META[b.vertical].color,
        glyph: GLYPHS[kind === 'more' ? 'more' : kind]!,
        title: b.name,
        subtitle: [b.categoryName, b.isOpen ? 'مفتوح الآن' : 'مغلق الآن', b.ratingAvg ? `★ ${b.ratingAvg}` : null].filter(Boolean).join(' · '),
        href: `/b/${encodeURIComponent(b.slug)}`,
        live: false,
        dim: !b.isOpen,
        phone: b.phone,
      };
    }),
    ...layers.events.map<Pin>((e) => ({
      key: `e:${e.id}`,
      kind: 'events',
      lat: e.lat,
      lng: e.lng,
      color: VERTICAL_META[e.kind === 'trip' ? 'trips' : 'events'].color,
      glyph: GLYPHS.events!,
      title: e.title,
      subtitle: `${e.live ? 'يجري الآن · ' : ''}${eventWhen(e.startsAt)} · ${e.price ? money(e.price) : 'مجاني'}`,
      href: `/events/${e.id}`,
      live: e.live,
      dim: false,
    })),
    ...layers.listings.map<Pin>((l) => ({
      key: `l:${l.id}`,
      kind: 'property',
      lat: l.lat,
      lng: l.lng,
      color: VERTICAL_META.property.color,
      glyph: GLYPHS.property!,
      title: l.title,
      subtitle: `${l.purpose === 'rent' ? 'للإيجار' : 'للبيع'} · ${money(l.price)}`,
      href: `/property/${l.id}`,
      live: false,
      dim: false,
    })),
    ...layers.news.map<Pin>((n) => ({
      key: `n:${n.slug}`,
      kind: 'news',
      lat: n.lat,
      lng: n.lng,
      color: VERTICAL_META.news.color,
      glyph: GLYPHS.news!,
      title: n.title,
      subtitle: `${n.category ?? 'أخبار'} · ${timeAgo(n.publishedAt)}`,
      href: `/news/${encodeURIComponent(n.slug)}`,
      live: n.fresh,
      dim: false,
    })),
  ];
}

/** Straight-line km (for sorting the guide list by nearness). */
function km(a: GeoPoint, b: GeoPoint): number {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}
const kmLabel = (d: number) => (d < 1 ? `${Math.round(d * 1000)} م` : `${d.toFixed(1)} كم`);

/** Room kept clear of the floating controls when framing pins (search + chips on top, list button below). */
const FRAME_PADDING = { top: 170, bottom: 96, left: 64, right: 40 };

/** The pins worth framing: all of a small set; for a big set, the core around the median (a far village pin must not shrink the city). */
function core(points: GeoPoint[]): GeoPoint[] {
  if (points.length < 8) return points;
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  const c = { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
  // Many pins: open on the busiest 70 % (the centre people care about); the rest is a pinch away.
  const far = points.map((p) => km(c, p)).sort((a, b) => a - b)[Math.floor(points.length * (points.length >= 12 ? 0.7 : 0.85))]!;
  return points.filter((p) => km(c, p) <= far);
}

/** Frame the given pins on screen (the city on open; the filter's results after a change), tilted when in 3D. */
function frame(m: MlMap, points: GeoPoint[], is3d: boolean, duration: number): void {
  const pts = core(points);
  if (pts.length === 0) return;
  let [w, s, e, n] = [pts[0]!.lng, pts[0]!.lat, pts[0]!.lng, pts[0]!.lat];
  for (const p of pts) {
    w = Math.min(w, p.lng);
    e = Math.max(e, p.lng);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  // A single pin (or a tight cluster) still shows its street.
  const pad = 0.002;
  const { clientWidth, clientHeight } = m.getContainer();
  const fits = clientWidth > FRAME_PADDING.left + FRAME_PADDING.right + 80 && clientHeight > FRAME_PADDING.top + FRAME_PADDING.bottom + 80;
  const bearing = is3d ? -18 : 0;
  const camera = m.cameraForBounds(
    [
      [w - pad, s - pad],
      [e + pad, n + pad],
    ],
    { padding: fits ? FRAME_PADDING : 24, bearing, maxZoom: 16.5 },
  );
  if (!camera) return;
  // The tilt pushes the far edge away, so step back a little to keep it in view.
  const zoom = (camera.zoom ?? 15) - (is3d && m.getPitch() < 20 ? 0.3 : 0);
  m.easeTo({ ...camera, zoom, bearing, pitch: is3d ? 50 : 0, duration });
}

/** Opens the phone's maps app with walking/driving directions to the pin. */
const directionsUrl = (p: GeoPoint) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

function pinElement(pin: Pin, onSelect: () => void): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `dari-pin${pin.live ? ' is-live' : ''}${pin.dim ? ' is-dim' : ''}`;
  el.setAttribute('aria-label', pin.title);
  el.style.setProperty('--pin', pin.color);
  el.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${pin.glyph}"/></svg>`;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect();
  });
  return el;
}

/** Messages to the host app when embedded (React Native WebView or an iframe). */
function post(message: Record<string, unknown>): boolean {
  const payload = JSON.stringify({ source: 'dari-map', ...message });
  const rn = (window as unknown as { ReactNativeWebView?: { postMessage(m: string): void } }).ReactNativeWebView;
  if (rn) return rn.postMessage(payload), true;
  if (window.parent !== window) return window.parent.postMessage(payload, '*'), true;
  return false;
}

interface Props {
  initial: MapLayers;
  /** `explore`: the live city map. `pick`: choose a precise delivery point. */
  mode?: 'explore' | 'pick';
  user?: GeoPoint | null;
  /** Polled for live updates (same-origin route). */
  liveUrl?: string;
  height?: string;
}

/** Live 3D city map (MapLibre): businesses, events, property and news, refreshed every 30 s. */
export function CityMap3D({ initial, mode = 'explore', user, liveUrl, height = '100dvh' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [layers, setLayers] = useState(initial);
  const [filter, setFilter] = useState<Kind | 'all'>('all');
  const [selected, setSelected] = useState<Pin | null>(null);
  const [ready, setReady] = useState(false);
  const [is3d, setIs3d] = useState(true);
  const [query, setQuery] = useState('');
  const [showList, setShowList] = useState(false);
  /** No WebGL (very old devices): the guide still works as a list. */
  const [failed, setFailed] = useState(false);
  const pins = useMemo(() => pinsOf(layers), [layers]);
  const counts = useMemo(() => ({ live: pins.filter((p) => p.live).length }), [pins]);
  const origin = user ?? layers.center;
  const visible = useMemo(() => {
    const q = normalizeArabic(query.trim());
    return pins
      .filter((p) => (filter === 'all' || p.kind === filter) && (!q || normalizeArabic(`${p.title} ${p.subtitle}`).includes(q)))
      .map((p) => ({ ...p, distance: km(origin, p) }))
      .sort((a, b) => a.distance - b.distance);
  }, [pins, filter, query, origin]);

  const focus = (p: Pin) => {
    setSelected(p);
    setShowList(false);
    map.current?.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.current.getZoom(), 16.2), duration: 900 });
  };

  /** Maps/phone links leave the embedded map through the host app (a WebView cannot open them itself). */
  const external = (e: { preventDefault(): void }, href: string) => {
    if (post({ type: 'external', href })) e.preventDefault();
  };

  const open = useCallback((href: string) => {
    if (!post({ type: 'open', href })) window.location.href = href;
  }, []);

  // Create the map once.
  useEffect(() => {
    let disposed = false;
    void import('maplibre-gl').then((ml) => {
      if (disposed || !box.current) return;
      if (ml.getRTLTextPluginStatus() === 'unavailable') void ml.setRTLTextPlugin('/vendor/mapbox-gl-rtl-text.js', true);
      const center = user ?? layers.center;
      let m: MlMap;
      try {
        m = new ml.Map({
          container: box.current,
          style: dariMapStyle(window.location.origin),
          center: [center.lng, center.lat],
          zoom: 13.4,
          pitch: 0,
          bearing: 0,
          maxPitch: 70,
          attributionControl: { compact: true },
        });
      } catch {
        // WebGL unavailable: fall back to the list guide.
        setFailed(true);
        setShowList(true);
        post({ type: 'ready' });
        return;
      }
      // A missing tile or glyph outside the bundled area is not fatal.
      m.on('error', () => undefined);
      map.current = m;
      m.on('load', () => {
        setReady(true);
        // Arrive in 3D: tilt into the city, framing every place on the map (the picker zooms onto the pin).
        if (mode === 'pick') m.easeTo({ zoom: 17, pitch: 30, duration: 1800 });
        else frame(m, pinsOf(layers), true, 1800);
        post({ type: 'ready' });
      });
      if (user) {
        const dot = document.createElement('div');
        dot.className = 'dari-me';
        dot.setAttribute('aria-label', 'موقعك');
        new ml.Marker({ element: dot }).setLngLat([user.lng, user.lat]).addTo(m);
      }
      m.on('click', () => setSelected(null));
      // Keep the canvas matched to its box (WebView/iframe and layout resizes).
      resize = new ResizeObserver(() => m.resize());
      resize.observe(box.current);
    });
    let resize: ResizeObserver | null = null;
    return () => {
      disposed = true;
      resize?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // The map is created once; data updates are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Re)draw markers for the current data and filter.
  useEffect(() => {
    if (!ready || mode === 'pick') return;
    let cancelled = false;
    void import('maplibre-gl').then((ml) => {
      if (cancelled || !map.current) return;
      markers.current.forEach((mk) => mk.remove());
      markers.current = visible.map((p) => new ml.Marker({ element: pinElement(p, () => setSelected(p)) }).setLngLat([p.lng, p.lat]).addTo(map.current!));
    });
    return () => {
      cancelled = true;
    };
  }, [visible, ready, mode]);

  // A new filter or search frames its results (skipped on open: the arrival animation does that).
  const framed = useRef(false);
  useEffect(() => {
    if (!ready || mode === 'pick' || !map.current) return;
    if (!framed.current) return void (framed.current = true);
    const t = setTimeout(() => frame(map.current!, visible, is3d, 900), 250);
    return () => clearTimeout(t);
    // Only the user's filter/search reframes; live data refreshes keep the camera where it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, query, ready, mode]);

  // Live: refresh every 30 s.
  useEffect(() => {
    if (!liveUrl || mode === 'pick') return;
    const t = setInterval(() => {
      void fetch(liveUrl, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<MapLayers>) : null))
        .then((next) => next && setLayers(next))
        .catch(() => undefined);
    }, 30_000);
    return () => clearInterval(t);
  }, [liveUrl, mode]);

  const toggle3d = () => {
    const next = !is3d;
    setIs3d(next);
    map.current?.easeTo({ pitch: next ? 58 : 0, bearing: next ? -18 : 0, duration: 700 });
  };
  const recenter = () => {
    if (!map.current) return;
    if (!user && mode === 'explore') return frame(map.current, visible, is3d, 800);
    const c = user ?? layers.center;
    map.current.easeTo({ center: [c.lng, c.lat], zoom: mode === 'pick' ? 17 : 15.4, duration: 800 });
  };
  const confirmPick = () => {
    const c = map.current?.getCenter();
    if (c) post({ type: 'picked', lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 });
  };

  return (
    <div className="relative w-full overflow-hidden bg-ivory" style={{ height }}>
      <style>{`
        .dari-pin{width:36px;height:36px;border-radius:50%;background:var(--pin);border:3px solid #fff;box-shadow:0 4px 12px rgba(11,20,36,.28);display:grid;place-items:center;cursor:pointer;padding:0}
        /* No position here: MapLibre's absolute positioning places the marker (and anchors the live ring). */
        .dari-pin.is-dim{filter:saturate(.35);opacity:.7}
        .dari-pin.is-live::after{content:'';position:absolute;inset:-9px;border-radius:50%;border:3px solid var(--pin);animation:dari-pulse 1.8s ease-out infinite}
        @keyframes dari-pulse{0%{transform:scale(.6);opacity:.9}100%{transform:scale(1.5);opacity:0}}
        .dari-me{width:18px;height:18px;border-radius:50%;background:#2F6BFF;border:3px solid #fff;box-shadow:0 0 0 8px rgba(47,107,255,.2)}
        @media (prefers-reduced-motion:reduce){.dari-pin.is-live::after{animation:none;opacity:.6}}
      `}</style>
      {/* Inline position: maplibre-gl.css sets `.maplibregl-map { position: relative }`, which would collapse a class-based inset. */}
      <div ref={box} style={{ position: 'absolute', inset: 0 }} role="region" aria-label="خريطة سلمية التفاعلية" />

      {mode === 'explore' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex items-center gap-2 self-start rounded-full bg-navy/90 px-4 py-2 text-sm text-champagne shadow-lg backdrop-blur">
            <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" /></span>
            <span className="font-bold">دليل سلمية</span>
            <span className="opacity-80">· {pins.length} على الخريطة{counts.live ? ` · ${counts.live} الآن` : ''}</span>
          </div>
          <label className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-full bg-white px-4 shadow-lg">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#5E5D5B" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (e.target.value) setShowList(true);
              }}
              placeholder="ابحث في دليل سلمية: صيدلية، مطعم، سباك…"
              aria-label="ابحث في دليل سلمية"
              className="min-w-0 flex-1 bg-transparent py-3 text-[15px] text-ink outline-none placeholder:text-muted/80"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="grid h-9 w-9 place-items-center rounded-full text-muted" aria-label="مسح البحث">
                ✕
              </button>
            )}
          </label>
          <div className="no-scrollbar pointer-events-auto -mx-3 flex gap-2 overflow-x-auto px-3">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold shadow-md ${filter === f.id ? 'bg-navy text-champagne' : 'bg-white/95 text-navy'}`}
                aria-pressed={filter === f.id}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={`absolute end-3 top-1/2 flex -translate-y-1/2 flex-col gap-2 ${failed ? 'hidden' : ''}`}>
        <button type="button" onClick={toggle3d} className="grid h-11 w-11 place-items-center rounded-full bg-white font-bold text-navy shadow-lg" aria-label={is3d ? 'عرض ثنائي الأبعاد' : 'عرض ثلاثي الأبعاد'}>
          {is3d ? '2D' : '3D'}
        </button>
        <button type="button" onClick={recenter} className="grid h-11 w-11 place-items-center rounded-full bg-white text-navy shadow-lg" aria-label={user ? 'موقعي' : 'مركز المدينة'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
      </div>

      {mode === 'pick' && (
        <>
          {/* Fixed centre pin: the map moves under it. */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full" aria-hidden>
            <svg width="44" height="54" viewBox="0 0 44 54"><path d="M22 52s18-16.5 18-30a18 18 0 0 0-36 0c0 13.5 18 30 18 30z" fill="#0B1424" /><circle cx="22" cy="22" r="8" fill="#C9A24B" /></svg>
          </div>
          <div className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-xl">
            <p className="text-center font-semibold text-navy">حرّك الخريطة حتى يصير الدبوس فوق باب بيتك تماماً</p>
            <button type="button" onClick={confirmPick} className="min-h-13 rounded-full bg-gold text-lg font-bold text-navy">تأكيد الموقع</button>
          </div>
        </>
      )}

      {mode === 'explore' && !failed && !selected && !showList && (
        <button
          type="button"
          onClick={() => setShowList(true)}
          className="absolute bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 flex min-h-12 -translate-x-1/2 items-center gap-2 rounded-full bg-navy px-6 font-bold text-champagne shadow-xl"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
          القائمة · {visible.length}
        </button>
      )}

      {mode === 'explore' && showList && (
        <section
          aria-label="نتائج الدليل"
          className={`absolute inset-x-0 bottom-0 flex flex-col rounded-t-3xl bg-white shadow-[0_-12px_32px_-12px_rgba(11,20,36,.35)] ${failed ? 'top-[168px] rounded-none' : 'max-h-[55%]'}`}
        >
          <header className="flex items-center gap-3 px-5 pb-2 pt-3">
            {!failed && <span className="absolute left-1/2 top-1.5 h-1.5 w-10 -translate-x-1/2 rounded-full bg-sand" aria-hidden />}
            <p className="flex-1 pt-2 font-bold text-navy">
              {visible.length} {query ? `نتيجة لـ«${query}»` : 'مكان'} <span className="font-normal text-muted">· الأقرب أولاً</span>
            </p>
            {!failed && (
              <button type="button" onClick={() => setShowList(false)} className="mt-2 min-h-11 rounded-full px-4 text-sm font-semibold text-navy ring-1 ring-sand">
                الخريطة
              </button>
            )}
          </header>
          {failed && <p className="px-5 pb-2 text-sm text-muted">جهازك لا يدعم عرض الخريطة، فهذا الدليل كقائمة.</p>}
          <ul className="flex-1 divide-y divide-sand/70 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
            {visible.slice(0, 200).map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => (failed ? open(p.href) : focus(p))} className={`flex w-full items-center gap-3 px-5 py-3 text-start ${p.dim ? 'opacity-70' : ''}`}>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: p.color }}>
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={p.glyph} /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-navy">{p.title}</span>
                    <span className="block truncate text-sm text-muted">{p.subtitle}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-muted">{kmLabel(p.distance)}</span>
                </button>
              </li>
            ))}
            {visible.length === 0 && <li className="px-5 py-10 text-center text-muted">لا نتائج. جرّب كلمة أخرى أو اختر «الكل».</li>}
          </ul>
        </section>
      )}

      {selected && mode === 'explore' && (
        <div className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-xl" role="dialog" aria-label={selected.title}>
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: selected.color }}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={selected.glyph} /></svg>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-navy">{selected.title}</p>
              <p className="truncate text-sm text-muted">{selected.subtitle}</p>
            </div>
            <span className="shrink-0 rounded-full bg-ivory px-3 py-1 text-xs font-semibold text-navy">{kmLabel(km(origin, selected))}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => open(selected.href)} className="min-h-11 flex-1 rounded-full bg-gold px-4 font-bold text-navy">فتح</button>
            <a href={directionsUrl(selected)} target="_blank" rel="noopener noreferrer" onClick={(e) => external(e, directionsUrl(selected))} className="grid min-h-11 flex-1 place-items-center rounded-full px-4 font-semibold text-navy ring-1 ring-sand">
              الاتجاهات
            </a>
            {selected.phone && (
              <a href={`tel:${selected.phone}`} onClick={(e) => external(e, `tel:${selected.phone}`)} className="grid min-h-11 flex-1 place-items-center rounded-full px-4 font-semibold text-navy ring-1 ring-sand">
                اتصال
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
