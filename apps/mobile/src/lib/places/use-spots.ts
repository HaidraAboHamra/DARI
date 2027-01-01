import { type GeoPoint, type MapLayers, matchesArabic } from '@dari/contracts';
import { useMemo } from 'react';
import { config } from '@/lib/config';
import { useApi } from '@/lib/query';
import { usePlaces } from './use-places';

export interface Spot {
  name: string;
  hint: string | null;
  location: GeoPoint;
  phone: string | null;
}
const SHOWN = 5;

/** Places people know by name: the city's shops, and the guide kept on this phone (works without internet). */
export function useSpots(text: string): Spot[] {
  const query = text.trim();
  const asked = query.length > 1;
  const { copy } = usePlaces();
  const shops = useApi<MapLayers>(asked ? '/map/layers' : null, { city: config.city }, { staleTime: 300_000 }).data?.businesses;
  return useMemo(() => {
    if (!asked) return [];
    const all: Spot[] = [
      ...(shops ?? []).map((b) => ({ name: b.name, hint: b.address ?? b.categoryName, location: { lat: b.lat, lng: b.lng }, phone: b.phone })),
      ...(copy?.places ?? []).map((p) => ({ name: p.name, hint: p.addressHint, location: { lat: p.lat, lng: p.lng }, phone: p.phone })),
    ];
    return all.filter((s) => matchesArabic(query, s.name)).slice(0, SHOWN);
  }, [asked, query, shops, copy]);
}
