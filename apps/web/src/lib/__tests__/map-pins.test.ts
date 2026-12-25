import type { CityPlace, MapLayers, PlacesSync } from '@dari/contracts';
import { describe, expect, it } from 'vitest';
import { buildGuide, filterPins, type GuideFilter, routePins } from '../map-pins';

const all = [0, 1, 2, 3, 4, 5, 6];
const place = (id: string, o: Partial<CityPlace> = {}): CityPlace => ({ id, slug: id, layer: 'pharmacies', name: id, addressHint: null, lat: 35.01, lng: 37.05, phone: null, whatsapp: null, openingHours: null, lastVerifiedAt: null, isSample: false, businessId: null, ...o });
const layer = (slug: string, businessCategorySlug: string | null = null) => ({ slug, nameAr: slug === 'pharmacies' ? 'صيدليات' : 'معالم', icon: 'x', color: '#000', sortOrder: 1, businessCategorySlug });
const sync = (places: CityPlace[]): PlacesSync => ({ full: true, cursor: '', timeZone: 'Asia/Damascus', layers: [layer('pharmacies', 'pharmacies'), layer('landmarks')], places, removedIds: [] });
const business = (id: string, categorySlug: string) => ({ id, slug: `s-${id}`, name: `نشاط ${id}`, vertical: 'health' as const, categoryName: null, categorySlug, phone: null, lat: 35, lng: 37, isOpen: false, ratingAvg: 0, logoUrl: null });
const live = { center: { lat: 35, lng: 37 }, businesses: [business('1', 'pharmacies'), business('2', 'clinics')], events: [], listings: [], news: [], generatedAt: '' } as MapLayers;
const at = { layer: null, query: '', openNow: false, me: null, now: new Date('2026-11-19T22:30:00Z'), timeZone: 'Asia/Damascus' }; // Fri 01:30 in Damascus

describe('buildGuide', () => {
  it('puts registered pharmacies on the pharmacies layer and shows a linked one once', () => {
    const { pins } = buildGuide(sync([place('a')]), live);
    expect(pins.map((p) => [p.id, p.layer])).toEqual([['p:a', 'pharmacies'], ['b:1', 'pharmacies'], ['b:2', 'live:businesses']]);
    const linked = buildGuide(sync([place('a', { businessId: '1' })]), live).pins;
    expect(linked.map((p) => p.id)).toEqual(['p:a', 'b:2']);
    expect(linked[0]!.href).toBe('/b/s-1');
  });
  it('keeps the guide layers even when empty, and survives missing data', () => {
    expect(buildGuide(sync([]), null).layers.map((l) => l.id)).toEqual(['pharmacies', 'landmarks']);
    expect(buildGuide(null, null)).toEqual({ layers: [], pins: [] });
    expect(buildGuide(null, live).pins).toHaveLength(2);
  });
});

describe('filterPins', () => {
  const { layers, pins } = buildGuide(
    sync([
      place('ليل', { name: 'صيدلية الأمل', openingHours: all.map((day) => ({ day, open: '18:00', close: '03:00' })), lat: 35.02 }),
      place('نهار', { name: 'صيدلية النور', openingHours: all.map((day) => ({ day, open: '09:00', close: '17:00' })) }),
      place('مجهول', { name: 'صيدلية الياسمين' }),
      place('قلعة', { name: 'قلعة', layer: 'landmarks', lat: 35.05 }),
    ]),
    null,
  );
  const ids = (f: Partial<GuideFilter>) => filterPins(pins, layers, { ...at, ...f }).map((p) => p.id.slice(2));

  it('«مفتوح الآن» keeps the night shift and drops closed and unknown', () => expect(ids({ openNow: true })).toEqual(['ليل']));
  it('labels unknown hours as unknown', () => expect(filterPins(pins, layers, at).find((p) => p.id === 'p:مجهول')!.open).toBe('unknown'));
  it('finds by name with another spelling, and by layer name', () => {
    expect(ids({ query: 'صيدليه امل' })).toEqual(['ليل']);
    expect(ids({ query: 'معالم' })).toEqual(['قلعة']);
  });
  it('sorts by distance only once the visitor shared a position', () => {
    expect(ids({ me: { lat: 35.05, lng: 37.05 } })[0]).toBe('قلعة');
    expect(filterPins(pins, layers, at).every((p) => p.km === null)).toBe(true);
  });
});

describe('tourist guide on the map', () => {
  const { layers, pins } = buildGuide(sync([place('castle', { guideSlug: 'qalaat', openingHours: [] }), place('bath')]), null);

  it('offers «اقرأ عنه» only for a place with a published page', () => {
    expect(pins.map((p) => [p.slug, p.guideHref])).toEqual([['castle', '/guide/qalaat'], ['bath', null]]);
  });

  it('turns a route into numbered stops in its own order, and keeps the paid label', () => {
    const at2 = (slug: string) => ({ slug, name: slug, lat: 35, lng: 37 });
    const stops = [
      { place: at2('bath'), note: 'أولاً', isAd: false, articleSlug: null },
      { place: at2('gone-from-map'), note: null, isAd: true, articleSlug: null },
      { place: at2('castle'), note: null, isAd: false, articleSlug: 'qalaat' },
      { place: at2('bath'), note: null, isAd: false, articleSlug: null },
    ];
    const route = { slug: 'day', title: 'يوم', summary: null, description: null, duration: null, status: 'published' as const, isSample: false, stops };
    const shown = filterPins(routePins(route, pins), layers, at);
    expect(shown.map((p) => [p.stop, p.title, p.isAd])).toEqual([[1, 'bath', false], [2, 'gone-from-map', true], [3, 'castle', false], [4, 'bath', false]]);
    expect(new Set(shown.map((p) => p.id)).size).toBe(4);
    expect(shown[2]!.guideHref).toBe('/guide/qalaat');
  });
});
