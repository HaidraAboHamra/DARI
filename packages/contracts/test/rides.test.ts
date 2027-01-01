import { describe, expect, it } from 'vitest';
import { DEFAULT_RIDE_SETTINGS as s, EMPTY_PLACE, recentPlaces, type Ride, RIDE_PLAN, RIDE_STAGE_LABEL, RIDE_STATUSES, ridePlace, rideReaches, rideStage, type SavedAddress } from '../src';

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

describe('planning a ride', () => {
  const at = { lat: 35.01, lng: 37.05 };
  const went = (text: string, status: Ride['status'] = 'completed') => ({ status, dropoff: { text, location: at } }) as Ride;
  it('names a place that was only pointed at', () => {
    expect(ridePlace({ ...EMPTY_PLACE, location: at }, 'pickup')).toEqual({ text: 'مكان محدّد على الخريطة', location: at });
    expect(ridePlace({ text: ' المشفى ', location: at, phone: '' }, 'dropoff').text).toBe('المشفى');
  });
  it('offers the places one really went to, once each', () => {
    const nameless = ridePlace({ ...EMPTY_PLACE, location: at }, 'dropoff').text;
    const saved = [{ place: { text: 'بيت الأهل' } }] as SavedAddress[];
    expect(recentPlaces([went('المشفى'), went('المشفى'), went(nameless), went('السوق', 'cancelled'), went('بيت الأهل'), went('الجامعة')], saved).map((p) => p.text)).toEqual(['المشفى', 'الجامعة']);
  });
  it('hands the plan to the map page and back', () => {
    const plan = { from: at, to: { lat: 35.02, lng: 37.06 }, cars: [at], vehicle: 'car' as const };
    expect(RIDE_PLAN.read(RIDE_PLAN.write(plan))).toEqual(plan);
    for (const bad of ['', '#', '#x', '#{}', `#${encodeURIComponent('{"from":{"lat":1}}')}`]) expect(RIDE_PLAN.read(bad)).toBeNull();
  });
});
