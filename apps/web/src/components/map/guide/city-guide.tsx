'use client';

import { distanceLabel, dutyStateAt, type GeoPoint, type GuideRoute, type MapLayers, type PlacesSync } from '@dari/contracts';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { buildGuide, filterPins, routePins, type ShownPin } from '@/lib/map-pins';
import { DutyBadge, LayerGlyph, OpenBadge, PlaceCard } from './place-card';

/** MapLibre stays in its own chunk: only this page asks for it, and only in the browser. */
const MapCanvas = dynamic(() => import('./map-canvas'), { ssr: false });

type MapState = 'loading' | 'ready' | 'failed';
type LocationState = 'idle' | 'asking' | 'on' | 'denied' | 'unavailable';

const LOCATION_NOTE: Partial<Record<LocationState, string>> = {
  denied: 'لم تسمح بالوصول إلى موقعك. فعّله من إعدادات المتصفح ثم اضغط الزر مرة ثانية.',
  unavailable: 'تعذّر تحديد موقعك الآن. تأكد أن خدمة الموقع تعمل وحاول مرة ثانية.',
};

const chip = (on: boolean) => `min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold shadow-md ${on ? 'bg-navy text-champagne' : 'bg-white text-navy'}`;

interface CityData {
  places: PlacesSync | null;
  live: MapLayers | null;
}

/** What the link asked for: one place, one layer, or a route. */
interface Props extends CityData {
  place?: string | null;
  layer?: string | null;
  route?: GuideRoute | null;
  /** The link asked for a route that is not there. */
  routeMissing?: boolean;
}

/** Straight away the pin the link named, so the card is in the first paint. */
const pinOf = (d: CityData, slug: string | null | undefined) => (slug && d.places?.places.find((p) => p.slug === slug)) || null;

/**
 * Salamiyah's interactive map and its list. Search, filters and the list work from the first
 * paint; the map appears behind them when it is ready, and if it never is, the list remains.
 */
export function CityGuide(initial: Props) {
  const [data, setData] = useState<CityData>({ places: initial.places, live: initial.live });
  const [route, setRoute] = useState(initial.route ?? null);
  const [linkNote, setLinkNote] = useState(
    initial.routeMissing ? 'هذا المسار غير متاح الآن.' : initial.place && initial.places && !pinOf(initial, initial.place) ? 'هذا المكان لم يعد على الخريطة.' : null,
  );
  const [retrying, setRetrying] = useState(false);
  const [mapState, setMapState] = useState<MapState>('loading');
  const [layer, setLayer] = useState<string | null>(initial.layer && initial.places?.layers.some((l) => l.slug === initial.layer) ? initial.layer : null);
  const [query, setQuery] = useState('');
  const [openNow, setOpenNow] = useState(false);
  const [duty, setDuty] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const p = pinOf(initial, initial.place);
    return p && `p:${p.id}`;
  });
  const [me, setMe] = useState<GeoPoint | null>(null);
  const [location, setLocation] = useState<LocationState>('idle');
  const [now, setNow] = useState(() => new Date(initial.places?.cursor ?? initial.live?.generatedAt ?? Date.now()));

  const search = useDeferredValue(query);
  const timeZone = data.places?.timeZone ?? 'Asia/Damascus';
  const { layers, pins } = useMemo(() => buildGuide(data.places, data.live), [data]);
  // Shown only on days someone filled the duty table: no table, no promise.
  const hasDuty = useMemo(() => pins.some((p) => dutyStateAt(p.duty, now, timeZone).state), [pins, now, timeZone]);
  const shown = useMemo(
    () =>
      route
        ? filterPins(routePins(route, pins), layers, { layer: null, query: '', openNow: false, me: null, now, timeZone })
        : filterPins(pins, layers, { layer, query: search, openNow, duty: duty && hasDuty, me, now, timeZone }),
    [route, pins, layers, layer, search, openNow, duty, hasDuty, me, now, timeZone],
  );
  const selected = shown.find((p) => p.id === selectedId) ?? null;
  const layerOf = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
  const missing = !data.places && !data.live && !route;

  const refresh = useCallback(async () => {
    const get = <T,>(url: string) =>
      fetch(url, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
        .catch(() => null);
    const [places, live] = await Promise.all([get<PlacesSync>('/api/map-places'), get<MapLayers>('/api/map-layers')]);
    setData((old) => ({ places: places ?? old.places, live: live ?? old.live }));
    setNow(new Date());
  }, []);

  // «مفتوح الآن» follows the clock; the data follows once a minute while the page is visible.
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [refresh]);

  /** Asked only when the button is pressed; kept in this page's memory, never sent or stored. */
  const locate = () => {
    if (me) {
      setMe(null);
      setLocation('idle');
      return;
    }
    if (!('geolocation' in navigator)) return setLocation('unavailable');
    setLocation('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocation('on');
        setListOpen(true);
        setSelectedId(null);
      },
      (e) => setLocation(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };

  const choose = (p: ShownPin) => {
    setSelectedId(p.id);
    setListOpen(false);
  };
  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    setListOpen(false);
  }, []);
  const onReady = useCallback(() => setMapState('ready'), []);
  const onFail = useCallback(() => setMapState('failed'), []);
  const retry = async () => {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  };

  const showList = (listOpen || mapState === 'failed' || missing) && !selected;
  const filtering = !!search.trim() || openNow || (duty && hasDuty) || !!layer;
  const note = LOCATION_NOTE[location] ?? linkNote;
  const closeRoute = () => {
    setRoute(null);
    setSelectedId(null);
    setListOpen(false);
  };

  return (
    <div className="relative flex h-[calc(100dvh-16rem)] min-h-[420px] w-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-sand bg-ivory">
      {mapState !== 'failed' && <MapCanvas layers={layers} pins={shown} isRoute={!!route} selected={selected} me={me} onSelect={onSelect} onReady={onReady} onFail={onFail} />}

      <div className="pointer-events-none relative z-10 flex flex-col gap-2 p-3 pt-7">
        {route ? (
          <div className="pointer-events-auto flex items-center gap-2 rounded-3xl bg-white py-1 pe-1 ps-4 shadow-lg">
            <Link href={`/guide/routes/${encodeURIComponent(route.slug)}`} className="min-w-0 flex-1 py-1.5">
              <span className="block truncate font-bold text-navy">{route.title}</span>
              <span className="block text-xs text-muted">{route.stops.length} محطات · الخط يبيّن الترتيب لا الشوارع</span>
            </Link>
            <button type="button" onClick={closeRoute} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted" aria-label="إغلاق المسار">
              ✕
            </button>
          </div>
        ) : (
          <>
            <div className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-full bg-white px-4 shadow-lg">
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedId(null);
                  setLinkNote(null);
                  setListOpen(!!e.target.value);
                }}
                placeholder="ابحث: صيدلية، معلم، جنب…"
                aria-label="ابحث على الخريطة"
                className="min-w-0 flex-1 bg-transparent py-3 text-base text-ink outline-none placeholder:text-muted/80"
              />
            </div>
            <div className="no-scrollbar pointer-events-auto -mx-3 flex gap-2 overflow-x-auto px-3 pb-1" role="group" aria-label="الطبقات والفلاتر">
              <button type="button" onClick={locate} disabled={location === 'asking'} aria-pressed={!!me} className={chip(!!me)}>
                {location === 'asking' ? 'نحدد موقعك…' : 'الأقرب إليّ'}
              </button>
              <button type="button" onClick={() => setOpenNow(!openNow)} aria-pressed={openNow} className={chip(openNow)}>
                مفتوح الآن
              </button>
              {hasDuty && (
                <button type="button" onClick={() => setDuty(!duty)} aria-pressed={duty} className={chip(duty)}>
                  صيدليات مناوبة
                </button>
              )}
              {pins.some((p) => p.guideHref) && (
                <Link href="/guide" className={`${chip(false)} inline-flex items-center`}>
                  اكتشف سلمية
                </Link>
              )}
              <button type="button" onClick={() => setLayer(null)} aria-pressed={!layer} className={chip(!layer)}>
                الكل
              </button>
              {layers.map((l) => (
                <button key={l.id} type="button" onClick={() => setLayer(layer === l.id ? null : l.id)} aria-pressed={layer === l.id} className={chip(layer === l.id)}>
                  {l.label}
                </button>
              ))}
              <Link href="/city-map/suggest" prefetch={false} className={`${chip(false)} inline-flex items-center`}>
                + أضف مكاناً
              </Link>
            </div>
          </>
        )}
        {note && (
          <p role="alert" className="pointer-events-auto rounded-2xl bg-white px-4 py-3 text-sm text-danger shadow-lg">
            {note}
          </p>
        )}
        {mapState === 'loading' && !showList && (
          <p role="status" className="self-center rounded-full bg-white/95 px-4 py-2 text-sm text-muted shadow">
            نحمّل الخريطة… القائمة جاهزة
          </p>
        )}
      </div>

      <div className="flex-1" />

      {!showList && !selected && (
        <div className="relative z-10 flex justify-center p-4">
          <Button variant="night" size="lg" onClick={() => setListOpen(true)}>
            {route ? 'المحطات' : 'القائمة'} · {shown.length}
          </Button>
        </div>
      )}

      {showList && (
        <section aria-label="قائمة الأماكن" className={`relative z-10 flex min-h-0 flex-col rounded-t-3xl bg-white shadow-[0_-12px_32px_-12px_rgba(11,20,36,.35)] ${mapState === 'failed' ? 'basis-[80%]' : 'max-h-[58%]'}`}>
          <header className="flex items-center gap-3 px-5 pb-2 pt-3">
            <p className="flex-1 font-bold text-navy" role="status">
              {missing ? 'الأماكن' : `${shown.length} ${route ? 'محطات' : 'مكان'}`} {me && <span className="font-normal text-muted">· الأقرب أولاً</span>}
            </p>
            {mapState !== 'failed' && !missing && (
              <Button variant="ghost" size="md" onClick={() => setListOpen(false)}>
                الخريطة
              </Button>
            )}
          </header>
          {mapState === 'failed' && <p className="px-5 pb-2 text-sm text-muted">تعذّر عرض الخريطة على هذا الجهاز أو الاتصال، فهذه الأماكن كقائمة.</p>}
          {missing ? (
            <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
              <p className="text-muted">تعذّر تحميل الأماكن. تحقق من الإنترنت وحاول مرة ثانية.</p>
              <Button onClick={() => void retry()} disabled={retrying}>
                {retrying ? 'نحاول…' : 'إعادة المحاولة'}
              </Button>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-sand/70 overflow-y-auto">
              {shown.slice(0, 200).map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => choose(p)} className="flex w-full items-center gap-3 px-5 py-3 text-start">
                    {p.stop ? (
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy font-bold text-champagne" aria-hidden>
                        {p.stop}
                      </span>
                    ) : (
                      <LayerGlyph layer={layerOf.get(p.layer)} />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-semibold text-navy">{p.title}</span>
                      <span className="block truncate text-sm text-muted">{p.addressHint ?? p.detail ?? layerOf.get(p.layer)?.label}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {p.isAd && <Badge tone="gold">إعلان</Badge>}
                      <DutyBadge pin={p} />
                      <OpenBadge state={p.open} />
                      {p.km !== null && <span className="text-xs tabular-nums text-muted">{distanceLabel(p.km)}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && (
                <li className="px-5 py-8 text-center text-muted">
                  {!filtering ? 'لا توجد أماكن على الخريطة بعد.' : openNow ? 'لا شيء مؤكد أنه مفتوح الآن. الأماكن ذات الدوام غير المعروف لا تظهر هنا.' : 'لا نتائج. جرّب كلمة أخرى أو اختر «الكل».'}
                </li>
              )}
            </ul>
          )}
        </section>
      )}

      {selected && (
        <div className="relative z-10 flex max-h-[62%] min-h-0 flex-col justify-end">
          <PlaceCard pin={selected} layer={layerOf.get(selected.layer)} onClose={() => setSelectedId(null)} />
        </div>
      )}
    </div>
  );
}
