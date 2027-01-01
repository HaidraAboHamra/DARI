import type { OpeningHours } from '../schemas/business';
import { isOpenOn } from './opening-hours';
import { addDays, localDate, weekdayOf, zonedTimeToUtc } from './time-zone';

/** Ordering ahead. */
export const SCHEDULE = { minMinutesAhead: 45, maxDaysAhead: 7, slotMinutes: 30 } as const;

export interface ScheduleDay {
  /** YYYY-MM-DD in the city. */
  date: string;
  /** Instants (ISO) a customer can choose. */
  slots: string[];
}

/** The times that can be booked now: after the notice, a week ahead, and only while the shop is open (when its hours are known). */
export function scheduleDays(now: Date, timeZone: string, hours?: OpeningHours | null): ScheduleDay[] {
  const first = now.getTime() + SCHEDULE.minMinutesAhead * 60_000;
  const last = now.getTime() + SCHEDULE.maxDaysAhead * 86_400_000;
  const today = localDate(now, timeZone);
  return Array.from({ length: SCHEDULE.maxDaysAhead + 1 }, (_, i) => {
    const date = addDays(today, i);
    const midnight = zonedTimeToUtc(date, '00:00', timeZone).getTime();
    const slots: string[] = [];
    for (let minutes = 0; minutes < 1440; minutes += SCHEDULE.slotMinutes) {
      const at = midnight + minutes * 60_000;
      if (at >= first && at <= last && (!hours?.length || isOpenOn(hours, weekdayOf(date), minutes))) slots.push(new Date(at).toISOString());
    }
    return { date, slots };
  }).filter((d) => d.slots.length > 0);
}
