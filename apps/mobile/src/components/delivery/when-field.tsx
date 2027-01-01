import { type OpeningHours, type ScheduleDay, scheduleDays } from '@dari/contracts';
import { clock, dayName, TIME_ZONE } from '@dari/contracts/i18n';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Chip, Segments } from '@/components/ui';
import { space } from '@/theme';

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
    <View style={{ gap: space(3) }}>
      <Segments label="متى" value={value ? 'later' : 'now'} options={[['now', 'الآن'], ['later', 'موعد لاحق']]} onChange={choose} />
      {value && day && (
        <>
          <Row>{days.map((d) => <Chip key={d.date} label={dayName(d.slots[0]!)} active={d === day} onPress={() => onChange(d.slots[0]!)} />)}</Row>
          <Row key={day.date}>{day.slots.map((s) => <Chip key={s} label={clock(s)} active={s === value} onPress={() => onChange(s)} />)}</Row>
        </>
      )}
    </View>
  );
}

const Row = ({ children }: { children: React.ReactNode }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
    {children}
  </ScrollView>
);
