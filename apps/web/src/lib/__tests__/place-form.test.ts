import type { CityPlace, PlacesSync } from '@dari/contracts';
import { describe, expect, it } from 'vitest';
import { articleBody } from '../guide-form';
import { buildGuide, filterPins } from '../map-pins';
import { changesOf, EMPTY_PLACE, filled, type PlaceDraft, readPlace } from '../place-form';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const hours = [{ day: 6, open: '09:00', close: '21:00' }];
const shown: PlaceDraft = { name: 'صيدلية الأمل', layer: 'pharmacies', addressHint: 'جنب البلدية', phone: '+963944123456', whatsapp: null, openingHours: hours, lat: 35.01, lng: 37.05 };

describe('place forms', () => {
  it('sends only what the visitor filled', () => {
    const place = readPlace(form({ name: ' فرن ', layer: 'services', lat: '35.01', lng: '37.05', phone: '', openingHours: '' }));
    expect(filled(place)).toEqual({ name: 'فرن', layer: 'services', lat: 35.01, lng: 37.05 });
    expect(readPlace(form({ lat: 'x', openingHours: '{bad' }))).toEqual(EMPTY_PLACE);
  });
  it('a correction carries the changes, and names what was emptied', () => {
    expect(changesOf(shown, shown)).toEqual({ proposal: {}, cleared: [] });
    expect(changesOf(shown, { ...shown, phone: null, whatsapp: '0933', lat: 35.02 })).toEqual({ proposal: { whatsapp: '0933', lat: 35.02, lng: 37.05 }, cleared: ['الهاتف'] });
  });
});

describe('guide editor', () => {
  it('keeps a filled field unconfirmed until it is ticked, and ignores empty ones', () => {
    const body = articleBody(form({ name: 'قلعة', summary: 'نبذة', history: 'سطر\r\nآخر', 'confirmed:summary': 'on', sources: '[{"title":"كتاب","url":null}]' }));
    expect(body).toMatchObject({ history: 'سطر\nآخر', safety: null, images: [], unconfirmed: ['history', 'sources'], reviewed: false });
  });
});

describe('duty on the map', () => {
  const place = (id: string, o: Partial<CityPlace>): CityPlace => ({ id, slug: id, layer: 'pharmacies', name: id, addressHint: null, lat: 35.01, lng: 37.05, phone: null, whatsapp: null, openingHours: null, lastVerifiedAt: null, isSample: false, businessId: null, ...o });
  const places: PlacesSync = {
    full: true, cursor: '', timeZone: 'Asia/Damascus', removedIds: [],
    layers: [{ slug: 'pharmacies', nameAr: 'صيدليات', icon: 'x', color: '#000', sortOrder: 1, businessCategorySlug: null }],
    places: [place('مناوبة', { openingHours: hours, duty: [{ date: '2026-12-26', from: '20:00', to: '08:00' }] }), place('عادية', {})],
  };
  const { layers, pins } = buildGuide(places, null);
  const at = { layer: null, query: '', openNow: true, me: null, timeZone: 'Asia/Damascus' };
  it('counts a pharmacy on duty as open past its usual hours', () => {
    expect(filterPins(pins, layers, { ...at, now: new Date('2026-12-27T00:00:00Z') }).map((p) => [p.title, p.onDuty.state])).toEqual([['مناوبة', 'now']]);
    expect(filterPins(pins, layers, { ...at, openNow: false, duty: true, now: new Date('2026-12-28T00:00:00Z') })).toEqual([]);
  });
});
