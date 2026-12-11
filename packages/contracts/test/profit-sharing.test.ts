import { describe, expect, it } from 'vitest';
import { addMonths, distributeProfit, monthLabelAr, monthOf, splitByWeights } from '../src';

const four = (carry: Partial<Record<string, number>> = {}) =>
  ['tech', 'growth', 'ops', 'care'].map((id) => ({ id, shareBps: 2500, carryIn: carry[id] ?? 0 }));

describe('splitByWeights', () => {
  it('always adds up to the total', () => {
    expect(splitByWeights(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitByWeights(7, [2500, 2500, 2500, 2500]).reduce((a, b) => a + b)).toBe(7);
    expect(splitByWeights(0, [1, 2])).toEqual([0, 0]);
    expect(splitByWeights(10, [0, 0])).toEqual([0, 0]);
  });
});

describe('distributeProfit', () => {
  it('gives each department 25 % and members by their points', () => {
    const r = distributeProfit({
      income: 1_000_000,
      expenses: 200_000,
      lossCarryIn: 0,
      departments: four(),
      points: [
        { departmentId: 'tech', userId: 'a', points: 6 },
        { departmentId: 'tech', userId: 'b', points: 2 },
        { departmentId: 'growth', userId: 'c', points: 3 },
        { departmentId: 'ops', userId: 'd', points: 1 },
        { departmentId: 'care', userId: 'e', points: 4 },
      ],
    });
    expect(r.profit).toBe(800_000);
    expect(r.departments.map((d) => d.pool)).toEqual([200_000, 200_000, 200_000, 200_000]);
    const amount = (u: string) => r.allocations.find((a) => a.userId === u)!.amount;
    expect(amount('a')).toBe(150_000);
    expect(amount('b')).toBe(50_000);
    expect(amount('c')).toBe(200_000);
    expect(r.allocations.reduce((s, a) => s + a.amount, 0)).toBe(800_000);
  });

  it('sums the points of one member across tasks', () => {
    const r = distributeProfit({
      income: 400,
      expenses: 0,
      lossCarryIn: 0,
      departments: four(),
      points: [
        { departmentId: 'tech', userId: 'a', points: 1 },
        { departmentId: 'tech', userId: 'a', points: 2 },
        { departmentId: 'tech', userId: 'b', points: 1 },
      ],
    });
    expect(r.allocations.filter((a) => a.departmentId === 'tech')).toEqual([
      { departmentId: 'tech', userId: 'a', points: 3, amount: 75 },
      { departmentId: 'tech', userId: 'b', points: 1, amount: 25 },
    ]);
  });

  it('keeps the pool of a department without approved tasks for next month', () => {
    const r = distributeProfit({ income: 400_000, expenses: 0, lossCarryIn: 0, departments: four(), points: [{ departmentId: 'tech', userId: 'a', points: 1 }] });
    const ops = r.departments.find((d) => d.departmentId === 'ops')!;
    expect(ops.allocated).toBe(0);
    expect(ops.carryOut).toBe(100_000);
    const next = distributeProfit({ income: 400_000, expenses: 0, lossCarryIn: 0, departments: four({ ops: ops.carryOut }), points: [{ departmentId: 'ops', userId: 'd', points: 2 }] });
    expect(next.allocations.find((a) => a.userId === 'd')!.amount).toBe(200_000);
  });

  it('carries a loss forward and absorbs it before sharing', () => {
    const loss = distributeProfit({ income: 100_000, expenses: 300_000, lossCarryIn: 0, departments: four(), points: [] });
    expect(loss.distributable).toBe(0);
    expect(loss.lossCarryOut).toBe(200_000);
    const after = distributeProfit({ income: 600_000, expenses: 0, lossCarryIn: loss.lossCarryOut, departments: four(), points: [] });
    expect(after.distributable).toBe(400_000);
    expect(after.lossCarryOut).toBe(0);
  });

  it('honours unequal shares', () => {
    const r = distributeProfit({
      income: 1000,
      expenses: 0,
      lossCarryIn: 0,
      departments: [
        { id: 'x', shareBps: 4000, carryIn: 0 },
        { id: 'y', shareBps: 6000, carryIn: 0 },
      ],
      points: [],
    });
    expect(r.departments.map((d) => d.share)).toEqual([400, 600]);
  });
});

describe('months', () => {
  it('formats and steps months', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthOf('2026-11-30')).toBe('2026-11');
    expect(monthOf(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12'); // already Dec 1 in Damascus (UTC+3)
    expect(monthLabelAr('2026-11')).toBe('تشرين الثاني 2026');
  });
});
