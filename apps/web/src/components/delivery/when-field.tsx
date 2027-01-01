'use client';

import { type OpeningHours, type ScheduleDay, scheduleDays } from '@dari/contracts';
import { useState } from 'react';
import { Field, Select } from '@/components/ui/primitives';
import { Segments } from '@/components/ui/segments';
import { clock, dayName, TIME_ZONE } from '@/lib/format';

/** Now, or a time in the coming week (ISO). A shop's hours limit what can be chosen. */
export function WhenField({ value, onChange, hours }: { value: string | null; onChange(value: string | null): void; hours?: OpeningHours }) {
  const [days, setDays] = useState<ScheduleDay[]>([]);
  const choose = (when: 'now' | 'later') => {
    if (when === 'now') return onChange(null);
    const next = scheduleDays(new Date(), TIME_ZONE, hours);
    setDays(next);
    onChange(next[0]?.slots[0] ?? null);
  };
  const day = days.find((d) => value !== null && d.slots.includes(value));
  return (
    <div className="flex flex-col gap-3">
      <Segments label="متى" value={value ? 'later' : 'now'} options={[['now', 'الآن'], ['later', 'موعد لاحق']]} onChange={choose} />
      {value && day && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="اليوم">
            <Select value={day.date} onChange={(e) => onChange(days.find((d) => d.date === e.target.value)!.slots[0]!)}>
              {days.map((d) => <option key={d.date} value={d.date}>{dayName(d.slots[0]!)}</option>)}
            </Select>
          </Field>
          <Field label="الساعة">
            <Select value={value} onChange={(e) => onChange(e.target.value)}>
              {day.slots.map((s) => <option key={s} value={s}>{clock(s)}</option>)}
            </Select>
          </Field>
        </div>
      )}
    </div>
  );
}
