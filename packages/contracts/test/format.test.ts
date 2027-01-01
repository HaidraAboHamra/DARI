import { describe, expect, it } from 'vitest';
import { countText, deliveryText, localPhone, money, timeAgo } from '../src/i18n/format';

describe('format', () => {
  it('formats stored amounts as new lira with Arabic digits', () => {
    expect(money(4_500_000)).toBe('٤٥٬٠٠٠ ل.س');
  });

  it('renders relative Arabic time', () => {
    const now = Date.parse('2026-11-19T12:00:00Z');
    expect(timeAgo('2026-11-19T11:59:30Z', now)).toBe('الآن');
    expect(timeAgo('2026-11-19T10:00:00Z', now)).toBe('قبل ساعتين');
    expect(timeAgo('2026-11-18T12:00:00Z', now)).toBe('أمس');
  });

  it('counts the way Arabic does', () => {
    expect([1, 2, 3, 10, 11, 100, 103].map((n) => countText(n, 'ride'))).toEqual(['مشوار واحد', 'مشواران', '٣ مشاوير', '١٠ مشاوير', '١١ مشواراً', '١٠٠ مشوار', '١٠٣ مشاوير']);
  });

  it('says what bringing an order costs', () => {
    const shop = { deliveryFee: 5_000, distanceKm: null, freeDeliveryOver: null };
    expect(deliveryText(shop)).toBe('التوصيل من ٥٠ ل.س');
    expect(deliveryText({ ...shop, distanceKm: 2, freeDeliveryOver: 30_000 })).toBe('التوصيل ٥٠ ل.س، ومجاني للطلبات من ٣٠٠ ل.س');
    expect(deliveryText({ ...shop, freeDeliveryOver: 0 })).toBe('توصيل مجاني');
  });

  it('says a local number the local way and leaves the others alone', () => {
    expect(['+963944123456', '0944123456', '+4915112345678', '+963112233445'].map(localPhone)).toEqual(['0944123456', '0944123456', '+4915112345678', '+963112233445']);
  });
});
