import type { AdminPlace, CityPlace, OpeningHours, PlaceProposal } from '@dari/contracts';

const str = (form: FormData, key: string): string | undefined => {
  const value = form.get(key);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
};

/** What the place forms edit. */
export type PlaceDraft = Pick<CityPlace, 'name' | 'layer' | 'addressHint' | 'phone' | 'whatsapp' | 'openingHours'> & { lat: number | null; lng: number | null };
export type EditablePlace = PlaceDraft & Partial<Pick<AdminPlace, 'id' | 'status' | 'lastVerifiedAt'>>;

export const EMPTY_PLACE: PlaceDraft = { name: '', layer: '', addressHint: null, phone: null, whatsapp: null, openingHours: null, lat: null, lng: null };

const FIELD_LABEL = { name: 'الاسم', layer: 'النوع', addressHint: 'العنوان', phone: 'الهاتف', whatsapp: 'واتساب', openingHours: 'أوقات الدوام' } as const;

function json<T>(form: FormData, key: string): T | null {
  try {
    return JSON.parse(str(form, key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

const coordinate = (form: FormData, key: string) => {
  const value = str(form, key);
  return value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
};

/** Reads the shared place fields. The API validates them; here is only the shape. */
export function readPlace(form: FormData): PlaceDraft {
  const hours = json<OpeningHours>(form, 'openingHours');
  return {
    name: str(form, 'name') ?? '',
    layer: str(form, 'layer') ?? '',
    addressHint: str(form, 'addressHint') ?? null,
    phone: str(form, 'phone') ?? null,
    whatsapp: str(form, 'whatsapp') ?? null,
    openingHours: Array.isArray(hours) && hours.length ? hours : null,
    lat: coordinate(form, 'lat'),
    lng: coordinate(form, 'lng'),
  };
}

/** A new place: only the fields the visitor filled. */
export function filled(place: PlaceDraft): PlaceProposal {
  return Object.fromEntries(Object.entries(place).filter(([, v]) => v !== null && v !== '')) as PlaceProposal;
}

/**
 * A correction: what differs from what the page showed. A field the visitor emptied cannot be a
 * proposal, so it is reported in words («احذف: الهاتف»).
 */
export function changesOf(before: PlaceDraft, after: PlaceDraft): { proposal: PlaceProposal; cleared: string[] } {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const proposal: Record<string, unknown> = {};
  const cleared: string[] = [];
  for (const key of Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[]) {
    if (same(before[key], after[key])) continue;
    if (after[key] === null || after[key] === '') cleared.push(FIELD_LABEL[key]);
    else proposal[key] = after[key];
  }
  if (after.lat !== null && after.lng !== null && (after.lat !== before.lat || after.lng !== before.lng)) Object.assign(proposal, { lat: after.lat, lng: after.lng });
  return { proposal: proposal as PlaceProposal, cleared };
}
