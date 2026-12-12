import { describe, expect, it } from 'vitest';
import {
  arabicDays,
  buildScaleBarcode,
  DEFAULT_SCALE,
  ean13CheckDigit,
  ean13Modules,
  expiryBucket,
  internalBarcode,
  isValidEan13,
  readScaleBarcode,
  scaleQty,
  variantLabel,
  variantMatrix,
} from '../src';

describe('retail helpers', () => {
  it('computes and checks EAN-13', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333932')).toBe(false);
    expect(ean13Modules('4006381333931')).toHaveLength(95);
    const own = internalBarcode(42);
    expect(own).toMatch(/^200000000042\d$/);
    expect(isValidEan13(own)).toBe(true);
  });

  it('reads weight and price scale labels', () => {
    const weight = { ...DEFAULT_SCALE, enabled: true };
    const code = buildScaleBarcode('21', 123, 1250, weight);
    expect(readScaleBarcode(code, weight)).toEqual({ plu: 123, kind: 'weight', grams: 1250 });
    expect(scaleQty({ plu: 123, kind: 'weight', grams: 1250 }, 40000, 'kg')).toBe(1.25);
    expect(readScaleBarcode(code, { ...weight, enabled: false })).toBeNull();
    expect(readScaleBarcode(code.slice(0, 12) + ((Number(code[12]) + 1) % 10), weight)).toBeNull();
    expect(readScaleBarcode(buildScaleBarcode('28', 123, 1250, weight), weight)).toBeNull();

    const price = { ...weight, mode: 'price' as const, priceFactor: 10 as const };
    const read = readScaleBarcode(buildScaleBarcode('22', 7, 5000, price), price);
    expect(read).toEqual({ plu: 7, kind: 'price', amount: 50000 });
    expect(scaleQty(read!, 40000, 'kg')).toBe(1.25);
  });

  it('expands size × colour and labels variants', () => {
    expect(variantMatrix(['S', 'M'], ['أحمر'])).toEqual([
      { size: 'S', color: 'أحمر' },
      { size: 'M', color: 'أحمر' },
    ]);
    expect(variantMatrix([], ['أسود', 'أبيض'])).toHaveLength(2);
    expect(variantLabel({ size: 'M', color: 'أحمر' })).toBe('أحمر / M');
  });

  it('buckets expiry dates', () => {
    expect(expiryBucket(-1)).toBe('expired');
    expect(expiryBucket(0)).toBe('month');
    expect(expiryBucket(60)).toBe('quarter');
    expect(expiryBucket(null)).toBe('later');
  });

  it('counts days in Arabic', () => {
    expect([1, 2, 5, 10, 11, -3].map((n) => arabicDays(n))).toEqual(['يوم واحد', 'يومان', '5 أيام', '10 أيام', '11 يوماً', '3 أيام']);
  });
});
