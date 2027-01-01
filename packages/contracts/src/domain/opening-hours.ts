import type { OpeningHours } from '../schemas/business';
import type { DutyShift } from '../types-places';
import { addDays, localDate } from './time-zone';

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Local weekday and minutes-since-midnight in the city's time zone. */
export function localClock(at: Date, timeZone: string): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: WEEKDAYS[get('weekday')] ?? 0, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
}

/**
 * Whether a business is open at `at`. Supports overnight shifts (e.g. 18:00–02:00),
 * which count for the day they started. Empty hours = unknown → treated as closed.
 */
export function isOpenAt(hours: OpeningHours, at: Date, timeZone: string): boolean {
  if (!hours.length) return false;
  const { day, minutes } = localClock(at, timeZone);
  return isOpenOn(hours, day, minutes);
}

/** The same for a weekday and the minutes since its midnight. */
export function isOpenOn(hours: OpeningHours, day: number, minutes: number): boolean {
  const yesterday = (day + 6) % 7;
  return hours.some((slot) => {
    const open = toMinutes(slot.open);
    const close = toMinutes(slot.close);
    if (close > open) return slot.day === day && minutes >= open && minutes < close;
    // Overnight: open today until midnight, or started yesterday and still running.
    return (slot.day === day && minutes >= open) || (slot.day === yesterday && minutes < close);
  });
}

/** The next time it opens after `at`, within a week; null when the hours are unknown. */
export function nextOpening(hours: OpeningHours | null | undefined, at: Date, timeZone: string): Date | null {
  if (!hours?.length) return null;
  const { day, minutes } = localClock(at, timeZone);
  const waits = hours.map((slot) => {
    const wait = ((slot.day - day + 7) % 7) * 1440 + toMinutes(slot.open) - minutes;
    return wait > 0 ? wait : wait + 7 * 1440;
  });
  return new Date(Math.floor(at.getTime() / 60_000) * 60_000 + Math.min(...waits) * 60_000);
}

export type OpenState = 'open' | 'closed' | 'unknown';

/** Like {@link isOpenAt}, but missing hours stay «unknown» instead of reading as closed. */
export function openStateAt(hours: OpeningHours | null | undefined, at: Date, timeZone: string): OpenState {
  if (!hours?.length) return 'unknown';
  return isOpenAt(hours, at, timeZone) ? 'open' : 'closed';
}

export const OPEN_STATE_LABEL: Record<OpenState, string> = { open: 'مفتوح الآن', closed: 'مغلق الآن', unknown: 'الدوام غير معروف' };

export type DutyState = 'now' | 'today' | null;
export const DUTY_LABEL: Record<'now' | 'today', string> = { now: 'مناوبة الآن', today: 'مناوبة اليوم' };

/**
 * A pharmacy's duty at `at`. «now» only when the hours are known and cover this minute (a night
 * duty runs into the next morning); «today» when the day matches but not the hour, or the hours
 * are unknown.
 */
export function dutyStateAt(duty: readonly DutyShift[] | null | undefined, at: Date, timeZone: string): { state: DutyState; shift: DutyShift | null } {
  if (!duty?.length) return { state: null, shift: null };
  const today = localDate(at, timeZone);
  const { minutes } = localClock(at, timeZone);
  const yesterday = addDays(today, -1);
  const running = duty.find((s) => {
    if (s.from === null || s.to === null) return false;
    const from = toMinutes(s.from);
    const to = toMinutes(s.to);
    if (to > from) return s.date === today && minutes >= from && minutes < to;
    return (s.date === today && minutes >= from) || (s.date === yesterday && minutes < to);
  });
  if (running) return { state: 'now', shift: running };
  // A duty that already ended today is over; one with unknown hours lasts the day.
  const later = duty.find((s) => s.date === today && (s.from === null || minutes < toMinutes(s.from)));
  return later ? { state: 'today', shift: later } : { state: null, shift: null };
}
