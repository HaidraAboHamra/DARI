import { describe, expect, it } from 'vitest';
import { distanceKm, matchesArabic, openStateAt, whatsappUrl } from '../src';

const TZ = 'Asia/Damascus'; // UTC+3
const utc = (d: number, h: number, m = 0) => new Date(Date.UTC(2026, 10, d, h, m)); // 19 Nov 2026 = Thursday (4)

describe('matchesArabic', () => {
  it.each([
    ['صيدليه', 'صيدلية الشفاء'],
    ['صيدلية', 'صيدليه الشفاء'],
    ['احمد', 'صيدلية أحمد'],
    ['إحمد', 'صيدلية آحمد'],
    ['مستشفي', 'جنب مستشفى سلمية'],
    ['الشفاء', 'صيدلية شفاء'],
    ['شفاء صيدلية', 'صَيْدَلِيَّة الشفاء'],
    ['', 'أي شيء'],
  ])('«%s» finds «%s»', (q, text) => expect(matchesArabic(q, text)).toBe(true));

  it('needs every word, across all fields', () => {
    expect(matchesArabic('صيدلية الفرن', 'صيدلية النور', 'مقابل الفرن')).toBe(true);
    expect(matchesArabic('صيدلية الحديقة', 'صيدلية النور', 'مقابل الفرن')).toBe(false);
  });
});

describe('openStateAt', () => {
  const night = [{ day: 4, open: '18:00', close: '02:00' }];
  it('says unknown, never closed, without hours', () => {
    for (const h of [null, undefined, []]) expect(openStateAt(h, utc(19, 9), TZ)).toBe('unknown');
  });
  it('keeps a shift open past midnight, Damascus time', () => {
    expect(openStateAt(night, utc(19, 14, 59), TZ)).toBe('closed'); // Thu 17:59
    expect(openStateAt(night, utc(19, 15), TZ)).toBe('open'); // Thu 18:00
    expect(openStateAt(night, utc(19, 22, 59), TZ)).toBe('open'); // Fri 01:59
    expect(openStateAt(night, utc(19, 23), TZ)).toBe('closed'); // Fri 02:00
  });
  it('wraps the week: Saturday night runs into Sunday', () => {
    expect(openStateAt([{ day: 6, open: '20:00', close: '04:00' }], utc(21, 23), TZ)).toBe('open'); // Sun 02:00
  });
  it('reads 00:00–00:00 as all day', () => {
    expect(openStateAt([{ day: 4, open: '00:00', close: '00:00' }], utc(19, 9), TZ)).toBe('open');
  });
});

it('measures the city centre to Shmemis castle (about 4.5 km)', () => {
  expect(distanceKm({ lat: 35.0118, lng: 37.0525 }, { lat: 35.0368, lng: 37.0135 })).toBeCloseTo(4.5, 0);
});

it('builds a wa.me link', () => expect(whatsappUrl('+963 944 000 111')).toBe('https://wa.me/963944000111'));
