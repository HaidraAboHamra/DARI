import type { GeoPoint, MapLayers, PlacesSync } from '@dari/contracts';
import { TIME_ZONE } from '@dari/contracts/i18n';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { buildGuide, filterPins } from '@/lib/map-pins';

export interface Spot {
  name: string;
  hint: string | null;
  location: GeoPoint;
  phone: string | null;
}

const SHOWN = 6;

/** Shops and places of the city whose name matches what is being typed. POST, so addresses stay out of the logs. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { q?: unknown } | null;
  const query = typeof body?.q === 'string' ? body.q.trim().slice(0, 60) : '';
  if (query.length < 2) return Response.json([]);
  const ask = { query: { city: config.city }, revalidate: 300, authenticated: false };
  const [places, live] = await Promise.all([api<PlacesSync>('/map/places', ask).catch(() => null), api<MapLayers>('/map/layers', ask).catch(() => null)]);
  const { layers, pins } = buildGuide(places, live && { ...live, events: [], listings: [], news: [] });
  const found = filterPins(pins, layers, { layer: null, query, openNow: false, me: null, now: new Date(), timeZone: TIME_ZONE });
  // Names first: a match in the address or the category comes after.
  found.sort((a, b) => Number(b.title.includes(query)) - Number(a.title.includes(query)));
  return Response.json(found.slice(0, SHOWN).map<Spot>((p) => ({ name: p.title, hint: p.addressHint ?? p.detail, location: { lat: p.lat, lng: p.lng }, phone: p.phone })));
}
