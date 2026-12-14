import type { OverviewRange, OverviewRangeQuery } from '@dari/contracts';
import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { ValidationError } from '../../common/errors/app-error';

/** Business days are counted in the city's time. */
export const TZ = 'Asia/Damascus';
/** Inlined (a constant, never user input) so GROUP BY sees the same expression as SELECT. */
const tz = sql.raw(`'${TZ}'`);
const DAY = 86_400_000;
const PRESET_DAYS: Record<OverviewRange, number> = { today: 1, '7d': 7, '30d': 30, '90d': 90, '365d': 365 };
const MAX_DAYS = 731;

export interface DayRange {
  from: string;
  to: string;
  days: number;
}

export const todayInCity = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number): string => toDay(toMs(d) + n * DAY);

/** The period asked for and the same-length period right before it (for comparisons). */
export function resolveRange(q: OverviewRangeQuery): { current: DayRange; previous: DayRange } {
  const today = todayInCity();
  let from: string;
  let to: string;
  if (q.from || q.to) {
    to = q.to ?? today;
    from = q.from ?? addDays(to, -29);
    if (Number.isNaN(toMs(from)) || Number.isNaN(toMs(to))) throw new ValidationError('تاريخ غير صالح');
    if (from > to) throw new ValidationError('تاريخ البداية بعد تاريخ النهاية');
  } else {
    to = today;
    from = addDays(today, -(PRESET_DAYS[q.range ?? '30d'] - 1));
  }
  const days = Math.round((toMs(to) - toMs(from)) / DAY) + 1;
  if (days > MAX_DAYS) throw new ValidationError('أقصى مدة للتقرير سنتان');
  const previous = { from: addDays(from, -days), to: addDays(from, -1), days };
  return { current: { from, to, days }, previous };
}

/** `column` falls inside the range's days (city time); uses the column's index. */
export function within(column: AnyColumn | SQL, r: { from: string; to: string }): SQL {
  return sql`${column} >= (${r.from}::date)::timestamp at time zone ${tz} and ${column} < (${r.to}::date + 1)::timestamp at time zone ${tz}`;
}

/** The city-time day of a timestamp column, as YYYY-MM-DD. */
export const dayOf = (column: AnyColumn): SQL<string> => sql<string>`to_char(${column} at time zone ${tz}, 'YYYY-MM-DD')`;

export function eachDay(r: DayRange): string[] {
  return Array.from({ length: r.days }, (_, i) => addDays(r.from, i));
}
