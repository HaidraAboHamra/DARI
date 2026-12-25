import type { OpeningHours } from './schemas/business';

/** A map layer («صيدليات», «معالم»…). Layers are rows, not code: a new one needs no app release. */
export interface MapLayerInfo {
  slug: string;
  nameAr: string;
  /** Glyph name; apps draw a plain dot for one they don't know. */
  icon: string;
  color: string;
  sortOrder: number;
  /** Registered businesses of this category also show on the layer. */
  businessCategorySlug: string | null;
}

/** A published place on the city map. */
export interface CityPlace {
  id: string;
  slug: string;
  layer: string;
  name: string;
  /** How people describe it: «جنب…», «مقابل…». */
  addressHint: string | null;
  lat: number;
  lng: number;
  phone: string | null;
  whatsapp: string | null;
  /** `null` = unknown (shown as «غير معروف», never as closed). */
  openingHours: OpeningHours | null;
  lastVerifiedAt: string | null;
  /** Demo data («تجريبي»): never created in production. */
  isSample: boolean;
  businessId: string | null;
  /** Its page in the tourist guide, when one is published (older offline copies lack it). */
  guideSlug?: string | null;
}

/**
 * One replication step from the server (PostgreSQL) to a device (SQLite / IndexedDB).
 * Without `since`: a full copy. With it: what changed after that cursor, plus the ids that
 * were unpublished or deleted. Applying the same step twice is harmless.
 */
export interface PlacesSync {
  full: boolean;
  /** Send back as `since` next time. */
  cursor: string;
  timeZone: string;
  layers: MapLayerInfo[];
  places: CityPlace[];
  removedIds: string[];
}
