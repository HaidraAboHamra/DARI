import type { GeoPoint } from '../schemas/common';
import { normalizeArabic, tokenizeArabic } from '../text/arabic';

/** What the map can show: the whole city and Shmemis castle (west, south, east, north). */
export const SALAMIYAH_BOUNDS = [36.95, 34.95, 37.15, 35.08] as const;
export const SALAMIYAH_CENTER: GeoPoint = { lat: 35.0118, lng: 37.0525 };

/** Straight-line distance in km. */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

export function distanceLabel(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} م` : `${km.toFixed(1)} كم`;
}

/**
 * Whether every word typed appears in the text, whatever the spelling (أ/إ/ا، ة/ه، ى/ي,
 * diacritics) and with or without «ال».
 */
export function matchesArabic(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = tokenizeArabic(query);
  if (!words.length) return true;
  const text = normalizeArabic(fields.filter(Boolean).join(' '));
  return words.every((w) => text.includes(w));
}

/** Digits for a wa.me link. */
export const whatsappUrl = (phone: string): string => `https://wa.me/${phone.replace(/\D/g, '')}`;

/** Opens the phone's maps app with directions to a point. */
export const directionsUrl = (p: GeoPoint): string => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
