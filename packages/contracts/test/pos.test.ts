import { describe, expect, it } from 'vitest';
import { posTender, posTotals, toBase, toMinor } from '../src';

describe('pos arithmetic', () => {
  it('totals lines with weights and discounts', () => {
    expect(posTotals([{ qty: 1.25, unitPrice: 40000 }, { qty: 2, unitPrice: 8000, discount: 1000 }], 500)).toEqual({ subtotal: 66000, discount: 1500, total: 64500 });
  });

  it('gives change in lira for mixed lira and dollar cash', () => {
    expect(posTender(64500, [{ method: 'cash', currency: 'USD', amount: 5 }], 13000)).toEqual({ paid: 65000, change: 500, shortfall: 0, changeValid: true });
    expect(posTender(64500, [{ method: 'cash', currency: 'SYP', amount: 50000 }], null)).toMatchObject({ shortfall: 14500, change: 0 });
    expect(posTender(1000, [{ method: 'bank', currency: 'SYP', amount: 5000 }], null).changeValid).toBe(false);
  });

  it('matches how the server values dollars', () => {
    expect(posTender(0, [{ method: 'cash', currency: 'USD', amount: 12.35 }], 13250.5).paid).toBe(toBase(toMinor(12.35, 'USD'), 'USD', 13250.5));
  });
});
