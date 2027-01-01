import { localPhone } from '../i18n/format';
import type { GeoPoint, Place } from '../schemas/common';

/** A place while it is being chosen in a form. */
export interface PlaceDraft {
  text: string;
  location: GeoPoint | null;
  phone: string;
}
export const EMPTY_PLACE: PlaceDraft = { text: '', location: null, phone: '' };
export const draftOf = (p: Place): PlaceDraft => ({ text: p.text, location: p.location ?? null, phone: p.contactPhone ? localPhone(p.contactPhone) : '' });
export const placeOf = (d: PlaceDraft): Place => ({ text: d.text.trim(), ...(d.location && { location: d.location }), ...(d.phone.trim() && { contactPhone: d.phone.trim() }) });
export const hasText = (d: PlaceDraft): boolean => d.text.trim().length >= 3;
/** Names offered when a new address is kept. */
export const ADDRESS_NAMES = ['البيت', 'العمل', 'بيت الأهل'] as const;
