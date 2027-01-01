import { describe, expect, it } from 'vitest';
import { formatMoney, fromLira, liraText, parseLira, parseNumber, toLira } from '../src';
import { lira, money } from '../src/i18n/format';

describe('new lira', () => {
  it('reads what people type', () => {
    for (const [text, lira] of [['380', 380], ['٣٨٠', 380], ['380.5', 380.5], ['٣٨٠٫٥', 380.5], ['1,250', 1250], ['١٬٢٥٠', 1250], ['12,5', 12.5], [' 1 250 ', 1250], ['1,250,000', 1_250_000], ['0', 0], ['12.', 12], ['.5', 0.5]] as const) {
      expect(parseNumber(text), text).toBe(lira);
      expect(parseLira(text), text).toBe(fromLira(lira));
    }
    for (const text of ['', ' ', 'abc', '12a', '1.2.3', '-', '١٢ ل.س']) expect(parseLira(text), text).toBeNull();
  });

  it('keeps whole stored units', () => {
    expect(fromLira(0.1 + 0.2)).toBe(30);
    expect(toLira(38_050)).toBe(380.5);
    expect(liraText(38_000)).toBe('380');
    expect(liraText(null)).toBe('');
    expect(parseLira(liraText(12_345))).toBe(12_345);
  });

  it('shows old amounts a hundred times smaller', () => {
    expect(money(38_000)).toBe('٣٨٠ ل.س');
    expect(money(38_050)).toBe('٣٨٠٫٥ ل.س');
    expect(money(-150_000)).toContain('١٬٥٠٠');
    expect(lira(45_000)).toBe('٤٥٠');
    expect(formatMoney(38_000, 'SYP')).toBe('٣٨٠ ل.س');
    expect(formatMoney(1250, 'USD')).toBe('$١٢٫٥٠');
  });
});
