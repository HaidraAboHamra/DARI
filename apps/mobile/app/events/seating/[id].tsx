import { type CityEvent, type EventSeatingAdmin, SEAT_STATE_COLOR, SEAT_STATE_LABEL, seatLabels, toggleOrganizerSeat, type VenueLayout } from '@dari/contracts';
import { number } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { List, Row } from '@/components/admin/kit';
import { PlanView } from '@/components/seating/plan-view';
import { Legend } from '@/components/seating/seat-picker';
import { Badge, Button, Card, Chip, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts, space } from '@/theme';

/**
 * The organizer's seating on the phone: link a plan to the event, then see who sits where and,
 * on the night, seat named guests, block seats or free them — the same rules as the web map.
 */
export default function EventSeatingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useApi<CityEvent>(`/events/${id}`);
  const q = useApi<EventSeatingAdmin>(event.data?.hasPlan ? `/events/${id}/seating` : null);
  const layouts = useApi<VenueLayout[]>(event.data?.businessId ? `/merchant/businesses/${event.data.businessId}/layouts` : null);
  if (!event.data || q.isLoading) return <Loading />;
  const refresh = () => Promise.all([event.refetch(), q.refetch()]);
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void refresh()}>
      <Stack.Screen options={{ title: 'خريطة الجلوس' }} />
      <T variant="title">{event.data.title}</T>
      {q.data ? <GuestMap key={q.data.layout.items.length + q.data.eventId} eventId={id} initial={q.data} /> : <T variant="muted">لم يُربط مخطط بهذه الفعالية بعد.</T>}
      <Setup eventId={id} layouts={layouts.data ?? []} linked={!!q.data} seatSelection={event.data.seatSelection} onDone={() => void refresh()} />
    </Screen>
  );
}

function Setup({ eventId, layouts, linked, seatSelection, onDone }: { eventId: string; layouts: VenueLayout[]; linked: boolean; seatSelection: boolean; onDone: () => void }) {
  const [layoutId, setLayoutId] = useState<string | null>(null);
  const [choose, setChoose] = useState(linked ? seatSelection : true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok?: string; error?: string } | null>(null);
  const send = async (body: { layoutId: string | null; seatSelection: boolean }, ok: string) => {
    setBusy(true);
    setNote(null);
    try {
      await api.request(`/events/${eventId}/seating`, { method: 'PUT', body });
      haptic.success();
      setNote({ ok });
      onDone();
    } catch (err) {
      setNote({ error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };
  if (!layouts.length) return linked ? null : <T variant="small">لا مخططات في مكتبة نشاطك بعد — ابدأ من «المخططات والمقاعد».</T>;
  return (
    <Section title={linked ? 'استبدال المخطط' : 'ربط مخطط'}>
      <Card style={{ gap: space(3) }}>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
          {layouts.map((l) => <Chip key={l.id} label={`${l.name} (${number(l.seats)})`} active={layoutId === l.id} onPress={() => setLayoutId(l.id)} />)}
        </View>
        <Chip label={choose ? '✓ الزبون يختار مقعده عند الشراء' : 'الزبون يختار مقعده عند الشراء'} active={choose} onPress={() => setChoose(!choose)} />
        <Button title={linked ? 'تحديث' : 'ربط المخطط'} disabled={!layoutId} loading={busy} onPress={() => void send({ layoutId, seatSelection: choose }, 'رُبط المخطط بالفعالية')} />
        {linked && <Button variant="ghost" title="إزالة المخطط" loading={busy} onPress={() => void send({ layoutId: null, seatSelection: false }, 'أُزيل المخطط')} />}
        {note?.ok && <T style={{ color: colors.success, fontFamily: fonts.bold }}>{note.ok}</T>}
        <ErrorText message={note?.error} />
      </Card>
    </Section>
  );
}

function GuestMap({ eventId, initial }: { eventId: string; initial: EventSeatingAdmin }) {
  const [seating, setSeating] = useState(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [guest, setGuest] = useState({ name: '', phone: '' });
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = useMemo(() => seatLabels(seating.layout, seating.kind), [seating]);
  const holders = useMemo(() => new Map(seating.holders.map((h) => [h.key, h])), [seating.holders]);
  const focus = picked.length === 1 ? holders.get(picked[0]!) : undefined;
  const freePicked = picked.filter((k) => !holders.has(k));
  const t = seating.totals;

  const toggle = (key: string) => {
    setError(null);
    haptic.select();
    setPicked((p) => toggleOrganizerSeat(seating.layout, p, key, new Set(holders.keys())));
  };

  const act = async (action: 'assign' | 'block' | 'free') => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.post<EventSeatingAdmin>(`/events/${eventId}/seats`, {
        seats: picked,
        action,
        ...(action === 'assign' && { guestName: guest.name.trim(), guestPhone: guest.phone.trim() || undefined }),
      });
      haptic.success();
      setSeating(next);
      setPicked([]);
      setGuest({ name: '', phone: '' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const list = seating.holders
    .filter((h) => !query.trim() || `${h.guestName ?? ''} ${h.label} ${h.ticketCode ?? ''}`.includes(query.trim()))
    .sort((a, b) => a.label.localeCompare(b.label, 'ar', { numeric: true }));

  return (
    <>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 12 }]}>
        <T variant="small">المقاعد {number(t.seats)}</T>
        <Legend color={SEAT_STATE_COLOR.sold} label={`مباعة ${number(t.sold)}`} />
        <Legend color={SEAT_STATE_COLOR.assigned} label={`لضيوف ${number(t.assigned)}`} />
        <Legend color={SEAT_STATE_COLOR.blocked} label={`مغلقة ${number(t.blocked)}`} />
        <T variant="small">شاغرة {number(t.free)}</T>
      </View>
      <PlanView
        layout={seating.layout}
        kind={seating.kind}
        onSeat={toggle}
        seatLook={(k) => {
          const h = holders.get(k);
          const ring = picked.includes(k);
          if (h) return { fill: SEAT_STATE_COLOR[h.state], ring };
          return ring ? { fill: colors.gold, ring } : { fill: '#D9D3C4' };
        }}
      />
      {focus ? (
        <Card style={{ gap: 6 }}>
          <View style={styles.row}>
            <T variant="label" style={{ flex: 1 }}>{focus.label}</T>
            <Badge label={SEAT_STATE_LABEL[focus.state]} tone={focus.state === 'sold' ? 'navy' : focus.state === 'assigned' ? 'success' : 'neutral'} />
          </View>
          {focus.guestName && <T>{focus.guestName}{focus.guestPhone ? ` · ${focus.guestPhone}` : ''}</T>}
          {focus.ticketCode && <T variant="small">التذكرة {focus.ticketCode}</T>}
          {focus.note && <T variant="small">{focus.note}</T>}
          {focus.state !== 'sold' && <Button small variant="ghost" title="تحرير المقعد" loading={busy} onPress={() => void act('free')} />}
        </Card>
      ) : freePicked.length > 0 ? (
        <Card style={{ gap: space(3) }}>
          <T variant="label">{freePicked.map((k) => labels.get(k) ?? k).join('، ')}</T>
          <Input label="اسم الضيف أو العائلة" value={guest.name} maxLength={80} onChangeText={(v) => setGuest({ ...guest, name: v })} />
          <Input label="الهاتف (اختياري)" value={guest.phone} keyboardType="phone-pad" maxLength={20} onChangeText={(v) => setGuest({ ...guest, phone: v })} />
          <View style={styles.row}>
            <Button title="أجلس الضيف" disabled={!guest.name.trim()} loading={busy} onPress={() => void act('assign')} style={{ flex: 1 }} />
            <Button variant="ghost" title="إغلاق المقاعد" loading={busy} onPress={() => void act('block')} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <T variant="muted">المس المقاعد الشاغرة لتجلس عليها ضيفاً أو تغلقها، والمشغولة لترى صاحبها.</T>
      )}
      <ErrorText message={error} />
      <Section title="قائمة الجلوس">
        <Input placeholder="ابحث باسم أو مقعد أو تذكرة…" value={query} onChangeText={setQuery} />
        {!list.length ? <T variant="muted">لا أحد بعد.</T> : (
          <List>
            {list.map((h, i) => (
              <Row key={h.key} first={i === 0} title={`${h.label} · ${h.guestName ?? '—'}`} subtitle={h.ticketCode ?? h.note ?? undefined} right={<Badge label={SEAT_STATE_LABEL[h.state]} tone={h.state === 'sold' ? 'navy' : h.state === 'assigned' ? 'success' : 'neutral'} />} onPress={() => setPicked([h.key])} />
            ))}
          </List>
        )}
      </Section>
    </>
  );
}
