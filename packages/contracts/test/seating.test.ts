import { describe, expect, it } from 'vitest';
import { busSeatLabels, itemSeats, LAYOUT_TEMPLATES, layoutSeats, MAX_SEATS_PER_BOOKING, newItem, seatGroup, seatingLayoutSchema, templateLayout, toggleBuyerSeat, toggleOrganizerSeat } from '../src';

describe('venue plans', () => {
  it('every template is a valid plan with the advertised seats', () => {
    const seats = Object.fromEntries(LAYOUT_TEMPLATES.map((t) => [t, layoutSeats(templateLayout(t)).length]));
    expect(seats).toEqual({ wedding: 96, theatre: 160, van14: 14, bus24: 24, bus45: 45, restaurant: 40 });
    for (const t of LAYOUT_TEMPLATES) expect(seatingLayoutSchema.safeParse(templateLayout(t)).success).toBe(true);
  });

  it('derives stable keys and readable labels', () => {
    const row = { ...newItem('row', 0, 0), id: 'rowB', label: 'B', seats: 3 };
    expect(itemSeats(row).map((s) => [s.key, s.label])).toEqual([['rowB-1', 'B1'], ['rowB-2', 'B2'], ['rowB-3', 'B3']]);
    const table = { ...newItem('round_table', 100, 100), id: 't1', label: 'طاولة 1', seats: 4 };
    const [top] = itemSeats(table);
    expect(top).toMatchObject({ key: 't1-1', label: 'طاولة 1 · 1', x: 100 });
    expect(top!.y).toBeLessThan(100);
  });

  it('rotates seats with their item', () => {
    const row = { ...newItem('row', 0, 0), id: 'r', seats: 2, rotation: 90 };
    expect(itemSeats(row)[1]).toMatchObject({ x: 0, y: 30 });
  });

  it('books whole tables together and numbers bus seats front to back', () => {
    const wedding = templateLayout('wedding');
    expect(seatGroup(wedding, 't1-3')).toHaveLength(8);
    expect(seatGroup(wedding, 't5-3')).toEqual(['t5-3']);
    const labels = busSeatLabels(templateLayout('van14'));
    expect(labels.get('l1-1')).toBe('1');
    expect([...labels.values()].at(-1)).toBe('14');
  });

  it('refuses duplicates and unknown zones', () => {
    const plan = templateLayout('theatre');
    expect(seatingLayoutSchema.safeParse({ ...plan, items: [...plan.items, plan.items[1]] }).success).toBe(false);
    expect(seatingLayoutSchema.safeParse({ ...plan, items: [{ ...plan.items[1]!, id: 'x', zoneId: 'nope' }] }).success).toBe(false);
  });
});

describe('seat picking rules (shared by web and app)', () => {
  const wedding = templateLayout('wedding');

  it('a buyer picks a whole VIP table at once, and cannot take a table with a sold seat', () => {
    const r = toggleBuyerSeat(wedding, [], 't1-3', new Set());
    expect(r.picked).toHaveLength(8);
    expect(toggleBuyerSeat(wedding, r.picked, 't1-5', new Set()).picked).toEqual([]);
    expect(toggleBuyerSeat(wedding, [], 't1-3', new Set(['t1-7'])).picked).toEqual([]);
    const many = ['t5', 't6'].flatMap((t) => Array.from({ length: 8 }, (_, i) => `${t}-${i + 1}`)).slice(0, MAX_SEATS_PER_BOOKING);
    expect(toggleBuyerSeat(wedding, many, 't1-1', new Set()).error).toBeTruthy();
  });

  it('the organizer picks a held seat alone, and free seats drop held ones', () => {
    const held = new Set(['t5-1']);
    expect(toggleOrganizerSeat(wedding, ['t6-1'], 't5-1', held)).toEqual(['t5-1']);
    expect(toggleOrganizerSeat(wedding, ['t5-1'], 't6-2', held)).toEqual(['t6-2']);
  });
});
