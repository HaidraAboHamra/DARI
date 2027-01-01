import { type OpeningHours, nextOpening, openStateAt, SCHEDULE } from '@dari/contracts';
import { ConflictError, ValidationError } from './errors/app-error';

/** Ordering ahead: not too soon to prepare, not too far to promise. */
export function assertAhead(at: Date): void {
  const minutes = (at.getTime() - Date.now()) / 60_000;
  if (minutes < SCHEDULE.minMinutesAhead) throw new ValidationError(`اختر موعداً بعد ${SCHEDULE.minMinutesAhead} دقيقة على الأقل، أو اطلب الآن بلا موعد`);
  if (minutes > SCHEDULE.maxDaysAhead * 1440) throw new ValidationError(`الموعد خلال ${SCHEDULE.maxDaysAhead} أيام فقط`);
}

/** A shop that is closed at that time cannot take the order. Shops with no hours on file always can. */
export function assertOpen(shop: { name: string; openingHours: OpeningHours }, timezone: string, scheduledFor?: Date): void {
  const at = scheduledFor ?? new Date();
  if (openStateAt(shop.openingHours, at, timezone) !== 'closed') return;
  if (scheduledFor) throw new ConflictError(`${shop.name} مغلق في هذا الموعد؛ اختر وقتاً ضمن دوامه`, 'CLOSED');
  const opens = nextOpening(shop.openingHours, at, timezone);
  const when = opens && new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: timezone, weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(opens);
  throw new ConflictError(`${shop.name} مغلق الآن${when ? `، يفتح ${when}` : ''}. يمكنك تحديد موعد لطلبك.`, 'CLOSED', { opensAt: opens?.toISOString() ?? null });
}
