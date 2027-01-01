import { toLira } from '../domain/lira';
import type { CouponKind } from '../enums';

/* Locale formatting shared by every client. Works on Hermes (React Native) too. */
const numberFormat = new Intl.NumberFormat('ar-SY');
const liraFormat = new Intl.NumberFormat('ar-SY', { maximumFractionDigits: 2 });

/** A stored amount, read in new lira (see domain/lira). */
export function money(amount: number, currency = 'SYP'): string {
  return `${currency === 'SYP' ? lira(amount) : numberFormat.format(amount)} ${currency === 'SYP' ? 'ل.س' : currency}`;
}

/** The same without the currency, for tables whose heading names it. */
export function lira(amount: number): string {
  return liraFormat.format(toLira(amount));
}

export function number(value: number): string {
  return numberFormat.format(value);
}

export function percent(value: number): string {
  return `${numberFormat.format(Math.round(value * 1000) / 10)}٪`;
}

/** What a discount code gives, in a few words. */
export function couponText(c: { kind: CouponKind; value: number }): string {
  return c.kind === 'free_delivery' ? 'توصيل مجاني' : c.kind === 'percent' ? `خصم ${number(c.value)}٪` : `خصم ${money(c.value)}`;
}

/** «دقيقة» agrees with its number. */
export function minutesText(n: number): string {
  if (n <= 1) return 'دقيقة';
  if (n === 2) return 'دقيقتين';
  const last = n % 100;
  return `${number(n)} ${last >= 3 && last <= 10 ? 'دقائق' : 'دقيقة'}`;
}

export const TIME_ZONE = 'Asia/Damascus';
const clockFormat = new Intl.DateTimeFormat('ar-SY', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });
const dayFormat = new Intl.DateTimeFormat('ar-SY', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TIME_ZONE });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });

export const clock = (at: string | number | Date): string => clockFormat.format(new Date(at));

/** «اليوم», «غداً», and by name after that. */
export function dayName(at: string | number | Date, now = Date.now()): string {
  const key = dayKey.format(new Date(at));
  return key === dayKey.format(now) ? 'اليوم' : key === dayKey.format(now + 86_400_000) ? 'غداً' : dayFormat.format(new Date(at));
}

export const dayAndClock = (at: string | number | Date, now = Date.now()): string => `${dayName(at, now)} ${clock(at)}`;

const relative = typeof Intl.RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat('ar', { numeric: 'auto' }) : null;
const FALLBACK_UNIT: Record<string, string> = { year: 'سنة', month: 'شهر', week: 'أسبوع', day: 'يوم', hour: 'ساعة', minute: 'دقيقة' };

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      const value = Math.round(seconds / size);
      if (relative) return relative.format(value, unit);
      // Engines without RelativeTimeFormat (some Hermes builds).
      return value < 0 ? `قبل ${Math.abs(value)} ${FALLBACK_UNIT[unit]}` : `بعد ${value} ${FALLBACK_UNIT[unit]}`;
    }
  }
  return 'الآن';
}

export function greeting(date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Damascus' }).format(date));
  if (hour < 12) return 'صباح الخير';
  if (hour < 18) return 'نهارك سعيد';
  return 'مساء الخير';
}
