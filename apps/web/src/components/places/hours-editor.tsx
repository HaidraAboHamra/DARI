'use client';

import type { OpeningHours } from '@dari/contracts';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { WEEKDAYS_AR } from '@/lib/weekdays';

type Slot = OpeningHours[number];
const time = 'h-11 rounded-2xl border border-sand bg-white px-2 text-center text-sm text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30';
/** The week as people read it here: from Saturday. */
const ORDER = [6, 0, 1, 2, 3, 4, 5];

/** Opening hours by day. Unknown hours stay unknown: the map then says «الدوام غير معروف». */
export function HoursEditor({ initial, error }: { initial: OpeningHours | null; error?: string }) {
  const [slots, setSlots] = useState<Slot[]>(initial ?? []);
  const [known, setKnown] = useState(!!initial?.length);
  const [all, setAll] = useState({ open: '09:00', close: '21:00' });

  const edit = (old: Slot, change: Partial<Slot>) => setSlots((list) => list.map((s) => (s === old ? { ...s, ...change } : s)));
  const everyDay = (open: string, close: string) => setSlots(ORDER.map((day) => ({ day, open, close })));

  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-2xl border border-sand p-4">
      <legend className="px-1 text-sm font-semibold text-navy">أوقات الدوام</legend>
      <input type="hidden" name="openingHours" value={known && slots.length ? JSON.stringify([...slots].sort((a, b) => a.day - b.day || a.open.localeCompare(b.open))) : ''} />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={known} onChange={(e) => setKnown(e.target.checked)} className="size-5 accent-gold" />
        أعرف أوقات الدوام
      </label>
      {known && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input type="time" aria-label="يفتح كل يوم" value={all.open} onChange={(e) => setAll({ ...all, open: e.target.value })} className={time} />
            <span className="text-sm text-muted">حتى</span>
            <input type="time" aria-label="يغلق كل يوم" value={all.close} onChange={(e) => setAll({ ...all, close: e.target.value })} className={time} />
            <Button type="button" variant="secondary" size="md" disabled={!all.open || !all.close} onClick={() => everyDay(all.open, all.close)}>
              لكل الأيام
            </Button>
            <Button type="button" variant="ghost" size="md" onClick={() => everyDay('00:00', '00:00')}>
              24 ساعة
            </Button>
          </div>
          <ul className="flex flex-col divide-y divide-sand/70">
            {ORDER.map((day) => {
              const mine = slots.filter((s) => s.day === day);
              return (
                <li key={day} className="flex flex-col gap-2 py-2">
                  <div className="flex min-h-11 items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy">{WEEKDAYS_AR[day]}</span>
                    <span className="flex items-center gap-1">
                      {!mine.length && <span className="text-sm text-muted">مغلق</span>}
                      {mine.length < 3 && (
                        <Button type="button" variant="ghost" size="md" onClick={() => setSlots([...slots, { day, open: mine.length ? '17:00' : '09:00', close: '21:00' }])}>
                          {mine.length ? '+ فترة ثانية' : 'يفتح'}
                        </Button>
                      )}
                    </span>
                  </div>
                  {mine.map((s, i) => (
                    <div key={i} className="flex flex-wrap items-center gap-2">
                      <input type="time" required aria-label={`${WEEKDAYS_AR[day]}: يفتح`} value={s.open} onChange={(e) => edit(s, { open: e.target.value })} className={`${time} min-w-[7.2rem] flex-1`} />
                      <span className="text-sm text-muted">{s.open === s.close ? '24 ساعة' : 'حتى'}</span>
                      <input type="time" required aria-label={`${WEEKDAYS_AR[day]}: يغلق`} value={s.close} onChange={(e) => edit(s, { close: e.target.value })} className={`${time} min-w-[7.2rem] flex-1`} />
                      <button type="button" onClick={() => setSlots(slots.filter((x) => x !== s))} className="grid size-11 shrink-0 place-items-center rounded-full text-danger" aria-label={`احذف فترة ${WEEKDAYS_AR[day]}`}>
                        ✕
                      </button>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {error && <span className="text-xs font-medium text-danger">{error}</span>}
    </fieldset>
  );
}
