import type { ContentStatus } from './enums';
import type { OpeningHours } from './schemas/business';
import type { PlaceProposal, SuggestionKind, SuggestionStatus } from './schemas/places';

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

/** One day a pharmacy is on duty. Times are null when the manager only knows the day. */
export interface DutyShift {
  /** The local day the duty starts (YYYY-MM-DD). */
  date: string;
  from: string | null;
  /** At or before `from`: it ends the next morning. */
  to: string | null;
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
  /** Duty days from yesterday on (pharmacies only; older offline copies lack it). */
  duty?: DutyShift[];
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

/** A visitor's suggestion as they see it. */
export interface MySuggestion {
  id: string;
  kind: SuggestionKind;
  status: SuggestionStatus;
  /** The proposed name, or the corrected place's. */
  title: string;
  /** Why it was not accepted. */
  reviewNote: string | null;
  createdAt: string;
}

/** A place as the manager edits it. */
export interface AdminPlace extends Omit<CityPlace, 'guideSlug' | 'duty'> {
  status: ContentStatus;
  updatedAt: string;
}

export interface AdminPlacesPage {
  items: AdminPlace[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminSuggestion extends MySuggestion {
  proposal: PlaceProposal;
  gone: boolean;
  note: string | null;
  photos: string[];
  sender: { name: string | null; phone: string };
  /** The place being corrected, as it is now; null when it has left the map. */
  place: AdminPlace | null;
  /** Published places close by or with the same name: maybe it is already on the map. */
  similar: { slug: string; name: string; meters: number }[];
  reviewedAt: string | null;
}

export interface DutyDay {
  date: string;
  shifts: { placeId: string; name: string; from: string | null; to: string | null }[];
}

export interface DutyTable {
  days: DutyDay[];
  /** Every pharmacy that can be put on duty. */
  pharmacies: { id: string; name: string; addressHint: string | null }[];
}
