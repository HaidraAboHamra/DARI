import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE_SETTINGS as s, rideReaches, RIDE_STAGE_LABEL, RIDE_STATUSES, rideStage } from '../src';

const at = (ageSeconds: number, rank: number, km = 1) => rideReaches(s, { ageSeconds, rank, km });

describe('who is asked to take a ride', () => {
  it('the nearest first, then one more every step', () => {
    expect([0, 1, 2].map((rank) => at(0, rank))).toEqual([true, false, false]);
    expect([0, 1, 2].map((rank) => at(s.stepSeconds, rank))).toEqual([true, true, false]);
    expect([0, 1, 2].map((rank) => at(s.stepSeconds * 2, rank))).toEqual([true, true, true]);
  });
  it('only inside the circle of the moment, and nobody after the time ends', () => {
    expect(at(0, 0, 3)).toBe(false);
    expect(at(s.stepSeconds, 0, 3)).toBe(true);
    expect(at(s.stepSeconds * 5, 0, 9)).toBe(false);
    expect(at(s.timeoutSeconds, 0)).toBe(false);
  });
  it('not before a head start has passed', () => expect(at(-1, 0)).toBe(false));
});

it('every state of a ride has its step', () => {
  for (const status of RIDE_STATUSES) expect(RIDE_STAGE_LABEL[rideStage(status)]).toBeTruthy();
});
