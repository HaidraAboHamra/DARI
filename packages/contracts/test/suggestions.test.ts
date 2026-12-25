import { describe, expect, it } from 'vitest';
import { createSuggestionSchema, dutyStateAt, saveDutySchema, saveGuideArticleSchema, savePlaceSchema } from '../src';

const TZ = 'Asia/Damascus'; // UTC+3
const at = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 11, d, h - 3, m)); // local December time
const key = '3f0c1c1e-8d1c-4b7e-9d52-0a5d4b1c2e3f';

describe('dutyStateAt («مناوبة»)', () => {
  const night = [{ date: '2026-12-26', from: '20:00', to: '08:00' }];
  it.each([
    ['before it starts', at(26, 19, 59), 'today'],
    ['when it starts', at(26, 20), 'now'],
    ['after midnight', at(27, 3), 'now'],
    ['when it ends', at(27, 8), null],
    ['the morning of its own day', at(26, 7), 'today'],
    ['the day before', at(25, 21), null],
    ['the night after', at(27, 21), null],
  ])('night duty %s', (_, when, state) => expect(dutyStateAt(night, when, TZ).state).toBe(state));

  it('a day duty is over once it ends', () => {
    const day = [{ date: '2026-12-26', from: '09:00', to: '17:00' }];
    expect(dutyStateAt(day, at(26, 12), TZ).state).toBe('now');
    expect(dutyStateAt(day, at(26, 17), TZ).state).toBeNull();
  });
  it('never says «الآن» when the hours are unknown', () => {
    const unknown = [{ date: '2026-12-26', from: null, to: null }];
    expect(dutyStateAt(unknown, at(26, 23), TZ).state).toBe('today');
    expect(dutyStateAt(unknown, at(27, 1), TZ).state).toBeNull();
  });
  it('the same time twice is a full day', () => {
    const full = [{ date: '2026-12-26', from: '08:00', to: '08:00' }];
    expect(dutyStateAt(full, at(27, 7, 59), TZ).state).toBe('now');
    expect(dutyStateAt(full, at(27, 8), TZ).state).toBeNull();
  });
  it('no table, no duty', () => {
    expect(dutyStateAt(undefined, at(26, 1), TZ).state).toBeNull();
    expect(dutyStateAt([], at(26, 1), TZ).state).toBeNull();
  });
});

describe('createSuggestionSchema', () => {
  const place = { name: 'صيدلية جديدة', layer: 'pharmacies', lat: 35.01, lng: 37.05 };
  const fresh = (proposal: object) => createSuggestionSchema.safeParse({ clientKey: key, kind: 'new', city: 'salamiyah', proposal });
  const fix = (o: object) => createSuggestionSchema.safeParse({ clientKey: key, kind: 'correction', placeId: key, ...o });

  it('takes a new place with a name, a kind and a spot', () => {
    expect(fresh(place).success).toBe(true);
    for (const f of ['name', 'layer', 'lat', 'lng']) expect(fresh({ ...place, [f]: undefined }).success).toBe(false);
  });
  it('refuses a spot outside the city map', () => expect(fresh({ ...place, lat: 33.5 }).success).toBe(false));
  it('refuses unknown hours written as an empty list, and a bad phone', () => {
    expect(fresh({ ...place, openingHours: [] }).success).toBe(false);
    expect(fresh({ ...place, phone: '12' }).success).toBe(false);
  });
  it('takes mobiles and landlines', () => {
    const phone = (p: string) => savePlaceSchema.shape.phone.parse(p);
    expect(phone('0944 123 456')).toBe('+963944123456');
    expect(phone('033 8812345')).toBe('+963338812345');
  });
  it('wants something in a correction', () => {
    expect(fix({}).success).toBe(false);
    expect(fix({ gone: true }).success).toBe(true);
    expect(fix({ note: 'الرقم خطأ' }).success).toBe(true);
    expect(fix({ proposal: { phone: '0944123456' } }).success).toBe(true);
    expect(fix({ proposal: { lat: 35.01 } }).success).toBe(false);
  });
  it('drops fields a visitor may not set', () => expect(JSON.stringify(fresh({ ...place, status: 'published', isSample: false }).data)).not.toContain('published'));
});

describe('manager forms', () => {
  const day = (shifts: object[]) => saveDutySchema.safeParse({ city: 'salamiyah', date: '2026-12-26', shifts }).success;
  it('duty hours come in pairs, one row per pharmacy', () => {
    expect(day([{ placeId: key, from: '20:00', to: '08:00' }])).toBe(true);
    expect(day([{ placeId: key, from: null, to: null }])).toBe(true);
    expect(day([{ placeId: key, from: '20:00', to: null }])).toBe(false);
    expect(day([{ placeId: key, from: '25:00', to: '08:00' }])).toBe(false);
    expect(day([{ placeId: key, from: null, to: null }, { placeId: key, from: null, to: null }])).toBe(false);
  });
  it('guide photos come from our server or an https address, never `//elsewhere`', () => {
    const url = saveGuideArticleSchema.shape.images.element.shape.url;
    expect(url.safeParse('/guide-photos/castle.jpg').success).toBe(true);
    expect(url.safeParse('//evil.example/x.jpg').success).toBe(false);
    expect(url.safeParse('javascript:alert(1)').success).toBe(false);
  });
});
