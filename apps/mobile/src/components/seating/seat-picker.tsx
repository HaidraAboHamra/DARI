import { type EventSeating, layoutSeats, seatLabels, seatPrice, type Ticket, toggleBuyerSeat } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, styles, T } from '@/components/ui';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { haptic } from '@/lib/haptics';
import { colors } from '@/theme';
import { PlanView } from './plan-view';

const TAKEN = '#C9C6BE';

/** Pick seats on the plan (whole tables go together), then book them in one ticket. */
export function SeatPicker({ seating, onBooked }: { seating: EventSeating; onBooked?: () => void }) {
  const { user } = useAuth();
  const { layout, kind, basePrice } = seating;
  const seats = useMemo(() => new Map(layoutSeats(layout).map((s) => [s.key, s])), [layout]);
  const labels = useMemo(() => seatLabels(layout, kind), [layout, kind]);
  const [taken, setTaken] = useState(() => new Set(seating.taken.map((t) => t.key)));
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (key: string) => {
    const r = toggleBuyerSeat(layout, picked, key, taken);
    if (r.picked.length !== picked.length) haptic.select();
    setPicked(r.picked);
    setError(r.error ?? null);
  };

  const total = picked.reduce((s, k) => s + seatPrice(layout, seats.get(k)!, basePrice), 0);

  const buy = async () => {
    if (!user) return router.push('/login');
    setBusy(true);
    setError(null);
    try {
      await api.post<Ticket>(`/events/${seating.eventId}/tickets`, { seats: picked });
      haptic.success();
      onBooked?.();
      router.replace('/tickets');
    } catch (err) {
      setError(errorMessage(err));
      const lost = err instanceof ApiError ? (err.details as { seats?: string[] } | undefined)?.seats : undefined;
      if (lost?.length) {
        setTaken((t) => new Set([...t, ...lost]));
        setPicked((p) => p.filter((k) => !lost.includes(k)));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 12, padding: 10 }}>
      <T variant="label">اختر مقاعدك</T>
      <PlanView
        layout={layout}
        kind={kind}
        onSeat={toggle}
        seatLook={(k) => (taken.has(k) ? { fill: TAKEN, disabled: true } : picked.includes(k) ? { fill: colors.gold, ring: true } : undefined)}
      />
      <View style={[styles.row, { flexWrap: 'wrap', gap: 12 }]}>
        {layout.zones.map((z) => (
          <Legend key={z.id} color={z.color} label={`${z.name} · ${money(z.price ?? basePrice)}`} />
        ))}
        <Legend color={TAKEN} label="محجوز" />
      </View>
      {picked.length > 0 ? (
        <>
          <T variant="small">{picked.map((k) => labels.get(k) ?? k).join('، ')}</T>
          <ErrorText message={error} />
          <Button title={`احجز ${picked.length} ${picked.length === 1 ? 'مقعد' : 'مقاعد'} — ${total ? money(total) : 'مجاناً'}`} loading={busy} onPress={() => void buy()} />
        </>
      ) : (
        <>
          <ErrorText message={error} />
          <T variant="muted">المس المقاعد على المخطط لاختيارها. اسحب المخطط جانباً لرؤية بقية الصالة.</T>
        </>
      )}
    </Card>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={[styles.row, { gap: 6 }]}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
      <T variant="small">{label}</T>
    </View>
  );
}
