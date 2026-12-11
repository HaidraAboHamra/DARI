import { describe, expect, it } from 'vitest';
import { createJournalSchema, createVoucherSchema, DEFAULT_CHART, SYSTEM_ACCOUNTS, toBase, toMinor } from '../src';

describe('erp money', () => {
  it('converts dollars to lira at the day rate, in integer units', () => {
    expect(toMinor(12.5, 'USD')).toBe(1250);
    expect(toBase(1250, 'USD', 13_000)).toBe(162_500);
    expect(toBase(5000, 'SYP', 1)).toBe(5000);
  });
});

describe('default chart', () => {
  it('has every system account exactly once and unique codes', () => {
    for (const key of SYSTEM_ACCOUNTS) expect(DEFAULT_CHART.filter((a) => a.systemKey === key)).toHaveLength(1);
    expect(new Set(DEFAULT_CHART.map((a) => a.code)).size).toBe(DEFAULT_CHART.length);
  });
});

describe('erp schemas', () => {
  it('rejects an unbalanced manual entry', () => {
    const lines = [
      { accountId: '0190f1a2-0000-7000-8000-000000000001', debit: 100 },
      { accountId: '0190f1a2-0000-7000-8000-000000000002', credit: 90 },
    ];
    expect(createJournalSchema.safeParse({ date: '2026-12-01', memo: 'تجربة', lines }).success).toBe(false);
    lines[1]!.credit = 100;
    expect(createJournalSchema.safeParse({ date: '2026-12-01', memo: 'تجربة', lines }).success).toBe(true);
  });
  it('needs a party for debts and an account for expenses', () => {
    expect(createVoucherSchema.safeParse({ kind: 'receipt', amount: 10 }).success).toBe(false);
    expect(createVoucherSchema.safeParse({ kind: 'expense', amount: 10 }).success).toBe(false);
  });
});
