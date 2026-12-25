import {
  type CityPlace,
  distanceKm,
  dutyStateAt,
  type DutyShift,
  type DutyState,
  type GuideRoute,
  type GeoPoint,
  type MapLayers,
  matchesArabic,
  type OpeningHours,
  type OpenState,
  openStateAt,
  type PlacesSync,
  VERTICAL_META,
} from '@dari/contracts';
import { eventWhen, money, timeAgo } from './format';

/** A layer as the map draws it. Rows of `map_layers` come first; the live city data follows. */
export interface GuideLayer {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export interface GuidePin {
  id: string;
  layer: string;
  title: string;
  detail: string | null;
  addressHint: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  whatsapp: string | null;
  /** Undefined for things without opening hours (news, property…); null = unknown hours. */
  openingHours?: OpeningHours | null;
  lastVerifiedAt: string | null;
  isSample: boolean;
  href: string | null;
  /** Slug of a guide place, for links to one pin (`?place=`). */
  slug?: string;
  /** «اقرأ عنه»: its page in the tourist guide. */
  guideHref?: string | null;
  /** Duty days of a pharmacy («مناوبة»). */
  duty?: DutyShift[];
  /** Position on the route being shown, from 1. */
  stop?: number;
  /** A paid stop: always labelled «إعلان». */
  isAd?: boolean;
}

const LIVE_LAYERS: GuideLayer[] = [
  { id: 'live:businesses', label: 'محلات وخدمات', icon: 'shopping', color: '#B8913A' },
  { id: 'live:events', label: 'فعاليات', icon: 'events', color: VERTICAL_META.events.color },
  { id: 'live:property', label: 'عقارات', icon: 'property', color: VERTICAL_META.property.color },
  { id: 'live:news', label: 'أخبار', icon: 'news', color: VERTICAL_META.news.color },
];

const placePin = (p: CityPlace, slugOf: Map<string, string>): GuidePin => ({
  id: `p:${p.id}`,
  layer: p.layer,
  title: p.name,
  detail: null,
  addressHint: p.addressHint,
  lat: p.lat,
  lng: p.lng,
  phone: p.phone,
  whatsapp: p.whatsapp,
  openingHours: p.openingHours,
  lastVerifiedAt: p.lastVerifiedAt,
  isSample: p.isSample,
  slug: p.slug,
  duty: p.duty,
  guideHref: p.guideSlug ? `/guide/${encodeURIComponent(p.guideSlug)}` : null,
  href: p.businessId && slugOf.has(p.businessId) ? `/b/${encodeURIComponent(slugOf.get(p.businessId)!)}` : null,
});

/** Joins the guide's places with the live city data. Either side may be missing (server trouble). */
export function buildGuide(places: PlacesSync | null, live: MapLayers | null): { layers: GuideLayer[]; pins: GuidePin[] } {
  const dbLayers = places?.layers ?? [];
  const layerOfCategory = new Map(dbLayers.filter((l) => l.businessCategorySlug).map((l) => [l.businessCategorySlug, l.slug]));
  const linked = new Set(places?.places.map((p) => p.businessId).filter(Boolean));
  const slugOf = new Map(live?.businesses.map((b) => [b.id, b.slug]));
  const known = new Set(dbLayers.map((l) => l.slug));
  const base = { addressHint: null, phone: null, whatsapp: null, lastVerifiedAt: null, isSample: false };

  const pins: GuidePin[] = [
    ...(places?.places ?? []).filter((p) => known.has(p.layer)).map((p) => placePin(p, slugOf)),
    ...(live?.businesses ?? [])
      .filter((b) => !linked.has(b.id))
      .map<GuidePin>((b) => ({
        ...base,
        id: `b:${b.id}`,
        layer: layerOfCategory.get(b.categorySlug ?? null) ?? 'live:businesses',
        title: b.name,
        detail: b.categoryName,
        addressHint: b.address ?? null,
        lat: b.lat,
        lng: b.lng,
        phone: b.phone,
        whatsapp: b.whatsapp ?? null,
        openingHours: b.openingHours ?? null,
        href: `/b/${encodeURIComponent(b.slug)}`,
      })),
    ...(live?.events ?? []).map<GuidePin>((e) => ({
      ...base,
      id: `e:${e.id}`,
      layer: 'live:events',
      title: e.title,
      detail: `${e.live ? 'يجري الآن · ' : ''}${eventWhen(e.startsAt)} · ${e.price ? money(e.price) : 'مجاني'}`,
      addressHint: e.venue,
      lat: e.lat,
      lng: e.lng,
      href: `/events/${e.id}`,
    })),
    ...(live?.listings ?? []).map<GuidePin>((l) => ({
      ...base,
      id: `l:${l.id}`,
      layer: 'live:property',
      title: l.title,
      detail: `${l.purpose === 'rent' ? 'للإيجار' : 'للبيع'} · ${money(l.price)}`,
      lat: l.lat,
      lng: l.lng,
      href: `/property/${l.id}`,
    })),
    ...(live?.news ?? []).map<GuidePin>((n) => ({
      ...base,
      id: `n:${n.slug}`,
      layer: 'live:news',
      title: n.title,
      detail: `${n.category ?? 'أخبار'} · ${timeAgo(n.publishedAt)}`,
      lat: n.lat,
      lng: n.lng,
      href: `/news/${encodeURIComponent(n.slug)}`,
    })),
  ];
  const used = new Set(pins.map((p) => p.layer));
  return {
    // The guide's own layers always show, even empty; the live ones only when they hold something.
    layers: [...dbLayers.map((l) => ({ id: l.slug, label: l.nameAr, icon: l.icon, color: l.color })), ...LIVE_LAYERS.filter((l) => used.has(l.id))],
    pins,
  };
}

/** The stops of a route as pins, in order. A stop keeps its place's card when the map has it. */
export function routePins(route: GuideRoute, pins: GuidePin[]): GuidePin[] {
  const bySlug = new Map(pins.flatMap((p) => (p.slug ? [[p.slug, p] as const] : [])));
  return route.stops.map((s, i) => ({
    ...(bySlug.get(s.place.slug) ?? { layer: 'landmarks', title: s.place.name, addressHint: null, lat: s.place.lat, lng: s.place.lng, phone: null, whatsapp: null, lastVerifiedAt: null, isSample: route.isSample, href: null }),
    id: `r:${i}`,
    detail: s.note,
    stop: i + 1,
    isAd: s.isAd,
  }));
}

export type ShownPin = GuidePin & { open: OpenState | null; km: number | null; onDuty: { state: DutyState; shift: DutyShift | null } };

export interface GuideFilter {
  layer: string | null;
  query: string;
  openNow: boolean;
  /** Pharmacies on duty now or later today. */
  duty?: boolean;
  me: GeoPoint | null;
  now: Date;
  timeZone: string;
}

/** Applies search, layer, «مفتوح الآن» and, once the visitor shared a position, nearest first. */
export function filterPins(pins: GuidePin[], layers: GuideLayer[], f: GuideFilter): ShownPin[] {
  const label = new Map(layers.map((l) => [l.id, l.label]));
  const shown = pins
    .filter((p) => !f.layer || p.layer === f.layer)
    .filter((p) => matchesArabic(f.query, p.title, p.detail, p.addressHint, label.get(p.layer)))
    .map<ShownPin>((p) => {
      const onDuty = dutyStateAt(p.duty, f.now, f.timeZone);
      // A pharmacy on duty is open, whatever its usual hours say.
      const open = onDuty.state === 'now' ? 'open' : p.openingHours === undefined ? null : openStateAt(p.openingHours, f.now, f.timeZone);
      return { ...p, onDuty, open, km: f.me ? distanceKm(f.me, p) : null };
    })
    .filter((p) => !f.duty || p.onDuty.state)
    .filter((p) => !f.openNow || p.open === 'open');
  return f.me ? shown.sort((a, b) => a.km! - b.km!) : shown;
}
