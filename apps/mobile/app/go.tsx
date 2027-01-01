import {
  type GeoPoint,
  type Ride,
  RIDE_PAYMENT_LABEL,
  RIDE_SCHEDULE,
  RIDE_STATUS_LABEL,
  type RidePayment,
  type RideQuote,
  type RideQuoteOption,
  VEHICLE_HINT,
  VEHICLE_LABEL,
  type VehicleType,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CityMapView } from '@/components/city-map-view';
import { Icon } from '@/components/icons';
import { LiveMap } from '@/components/live-map';
import { Badge, Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { config } from '@/lib/config';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useLocation } from '@/lib/location';
import { newId } from '@/lib/pos/ids';
import { useApi } from '@/lib/query';
import { webBase } from '@/lib/web-base';
import { colors, fonts } from '@/theme';

interface Spot {
  text: string;
  location: GeoPoint;
}
type Picking = 'pickup' | 'dropoff' | null;
const ENDED = ['completed', 'cancelled', 'no_drivers'];
const CANCEL_REASONS = ['تأخر السائق', 'غيّرت خطتي', 'طلبت بالخطأ', 'وجدت وسيلة أخرى'];

/** «داري GO»: where to, the fixed price per vehicle, then the trip live on the map. */
export default function Go() {
  const { user } = useAuth();
  const current = useApi<{ ride: Ride | null }>(user ? '/rides/current' : null, undefined, { refetchInterval: 5000 });
  const [rideId, setRideId] = useState<string | null>(null);
  const tracked = useApi<Ride>(rideId ? `/rides/${rideId}` : null, undefined, { refetchInterval: 3000 });

  // Pick up a ride already in progress (app reopened).
  useEffect(() => {
    const r = current.data?.ride;
    if (r && !rideId) setRideId(r.id);
  }, [current.data, rideId]);

  if (!user) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'داري GO' }} />
        <Empty title="مشوارك بسعر معروف مسبقاً" hint="ادخل برقم موبايلك لتطلب تكسي أو دراجة أو سيارة نقل.">
          <Button title="تسجيل الدخول" onPress={() => router.push('/login')} />
        </Empty>
      </Screen>
    );
  }
  if (current.isLoading) return <Loading />;

  const ride = tracked.data;
  const done = () => {
    setRideId(null);
    void current.refetch();
  };
  return (
    <>
      <Stack.Screen options={{ title: 'داري GO' }} />
      {ride ? <Trip ride={ride} onChange={() => void tracked.refetch()} onDone={done} /> : <Planner onRequested={(r) => setRideId(r.id)} />}
    </>
  );
}

// ── Planning ────────────────────────────────────────────────────────────────────────────────────

function Planner({ onRequested }: { onRequested: (r: Ride) => void }) {
  const { location, locate, locating } = useLocation();
  const [pickup, setPickup] = useState<Spot | null>(location ? { text: location.label, location: location.point } : null);
  const [dropoff, setDropoff] = useState<Spot | null>(null);
  const [picking, setPicking] = useState<Picking>(null);
  const [vehicle, setVehicle] = useState<VehicleType>('car');
  const [payment, setPayment] = useState<RidePayment>('cash');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(newId);
  const [later, setLater] = useState(false);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<number | null>(null);
  const [booked, setBooked] = useState<Ride | null>(null);
  const upcoming = useApi<Ride[]>('/rides/upcoming');
  const slots = scheduleSlots(day);
  const scheduledAt = later && slot !== null ? new Date(slot) : null;

  useEffect(() => {
    if (!pickup && location) setPickup({ text: location.label, location: location.point });
  }, [location, pickup]);

  const quote = useQuery<RideQuote>({
    queryKey: ['ride-quote', pickup?.location, dropoff?.location],
    queryFn: () => api.post<RideQuote>('/rides/quote', { pickup: pickup!.location, dropoff: dropoff!.location }),
    enabled: !!pickup && !!dropoff,
    refetchInterval: 20_000,
  });
  const q = quote.data;
  const chosen = q?.options.find((o) => o.vehicleType === vehicle) ?? q?.options[0];
  const short = payment === 'wallet' && q && chosen && q.walletBalance < chosen.fare;

  const request = async () => {
    if (!pickup || !dropoff || !chosen) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<Ride>('/rides', { city: config.city, pickup, dropoff, vehicleType: chosen.vehicleType, payment, note: note.trim() || undefined, key, ...(scheduledAt && { scheduledAt: scheduledAt.toISOString() }) });
      haptic.success();
      if (r.status === 'scheduled') {
        setBooked(r);
        setKey(newId());
        setDropoff(null);
        void upcoming.refetch();
      } else onRequested(r);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card style={{ gap: 0, padding: 0, overflow: 'hidden' }}>
        <PlaceRow dot={colors.gold} label="من" value={pickup?.text ?? 'حدّد نقطة الانطلاق'} onPress={() => setPicking('pickup')} />
        <View style={{ height: 1, backgroundColor: colors.sand, marginStart: 44 }} />
        <PlaceRow dot={colors.navy} label="إلى" value={dropoff?.text ?? 'إلى أين؟ اختر على الخريطة'} onPress={() => setPicking('dropoff')} strong={!dropoff} />
      </Card>
      {!pickup && <Button title={locating ? 'جارٍ تحديد موقعك…' : 'انطلق من موقعي الحالي (GPS)'} variant="secondary" loading={locating} onPress={() => void locate()} />}

      {pickup && dropoff && (
        <>
          {quote.isLoading && <Loading />}
          {quote.error && <ErrorText message={errorMessage(quote.error)} />}
          {q && (
            <>
              {q.distanceKm < 0.2 ? (
                <T style={{ color: colors.danger }}>الوجهة قريبة جداً من نقطة الانطلاق؛ حرّك الدبوس إلى وجهتك.</T>
              ) : (
                <T variant="muted">{q.distanceKm} كم · نحو {q.minutes} دقيقة · السعر ثابت لا يتغيّر</T>
              )}
              <View style={{ gap: 10 }}>
                {q.options.map((o) => <VehicleOption key={o.vehicleType} o={o} active={o.vehicleType === chosen?.vehicleType} onPress={() => setVehicle(o.vehicleType)} />)}
              </View>
              <View style={[styles.row, { gap: 8 }]}>
                {(['cash', 'wallet'] as const).map((p) => (
                  <Chip key={p} label={p === 'wallet' ? `${RIDE_PAYMENT_LABEL[p]} · ${money(q.walletBalance)}` : RIDE_PAYMENT_LABEL[p]} active={payment === p} onPress={() => setPayment(p)} />
                ))}
              </View>
              {short && (
                <Pressable onPress={() => router.push('/wallet')}>
                  <T style={{ color: colors.danger }}>رصيدك لا يكفي لهذا المشوار. اشحن محفظتك ←</T>
                </Pressable>
              )}
              <View style={[styles.row, { gap: 8 }]}>
                <Chip label="الآن" active={!later} onPress={() => setLater(false)} />
                <Chip label="احجز لموعد" active={later} onPress={() => setLater(true)} />
              </View>
              {later && (
                <Card style={{ gap: 10 }}>
                  <View style={[styles.row, { gap: 8 }]}>
                    {['اليوم', 'غداً', 'بعد غد'].map((d, i) => <Chip key={d} label={d} active={day === i} onPress={() => { setDay(i); setSlot(null); }} />)}
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {slots.map((t) => <Chip key={t} label={clock(t)} active={slot === t} onPress={() => setSlot(t)} />)}
                    {!slots.length && <T variant="muted">لا مواعيد متبقية اليوم؛ اختر غداً.</T>}
                  </ScrollView>
                  <T variant="small">نبدأ البحث عن سائق قبل الموعد بعشر دقائق، ونُعلمك فوراً. مناسب لسيارة النقل والسفر الصباحي.</T>
                </Card>
              )}
              <Input placeholder="ملاحظة للسائق (اختياري): أمام الصيدلية، معي أغراض…" value={note} onChangeText={setNote} maxLength={200} />
              <ErrorText message={error} />
              {chosen && (
                <Button
                  title={later ? `احجز ${VEHICLE_LABEL[chosen.vehicleType]}${scheduledAt ? ` · ${clock(scheduledAt.getTime())}` : ''} · ${money(chosen.fare)}` : `اطلب ${VEHICLE_LABEL[chosen.vehicleType]} · ${money(chosen.fare)}`}
                  loading={busy}
                  disabled={!!short || busy || q.distanceKm < 0.2 || (later && !scheduledAt)}
                  onPress={() => void request()}
                />
              )}
            </>
          )}
        </>
      )}

      {booked && (
        <Card style={{ gap: 4, borderColor: colors.gold }}>
          <T variant="label">تم الحجز ✓</T>
          <T variant="muted">{VEHICLE_LABEL[booked.vehicleType]} {booked.scheduledAt ? `${dayName(booked.scheduledAt)} الساعة ${clock(new Date(booked.scheduledAt).getTime())}` : ''} · {money(booked.fare)}</T>
        </Card>
      )}
      {!!upcoming.data?.length && (
        <Section title="مشاويرك المحجوزة">
          {upcoming.data.map((r) => (
            <Card key={r.id} style={{ gap: 6 }}>
              <T variant="label">{VEHICLE_LABEL[r.vehicleType]} · {r.scheduledAt ? `${dayName(r.scheduledAt)} ${clock(new Date(r.scheduledAt).getTime())}` : ''}</T>
              <T variant="small">{r.pickup.text} ← {r.dropoff.text} · {money(r.fare)}</T>
              <Button
                small
                title="إلغاء الحجز"
                variant="ghost"
                onPress={() =>
                  confirmAction('إلغاء الحجز؟', 'لن نبحث عن سائق لهذا الموعد.', 'إلغاء الحجز', () => {
                    void api.post(`/rides/${r.id}/cancel`, { reason: 'ألغاه الراكب قبل الموعد' }).then(() => upcoming.refetch());
                  })
                }
              />
            </Card>
          ))}
        </Section>
      )}

      <Pressable onPress={() => router.push('/events?kind=trip')} accessibilityRole="button" style={({ pressed }) => [styles.row, { gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.sand, opacity: pressed ? 0.85 : 1 }]}>
        <Icon name="list" size={22} color={colors.navy} />
        <View style={{ flex: 1 }}>
          <T variant="label">سفر بين المدن</T>
          <T variant="small">رحلات وبولمانات بمقاعد محجوزة: حماة، حمص، دمشق…</T>
        </View>
        <Icon name="chevron" size={18} color={colors.muted} />
      </Pressable>

      <Card style={{ gap: 6, backgroundColor: '#EBD59633', borderColor: colors.champagne }}>
        <View style={[styles.row, { gap: 8 }]}>
          <Icon name="shield" size={20} color={colors.goldDeep} />
          <T variant="label">رحلتك بأمان</T>
        </View>
        <T variant="muted">سائقون معتمدون من داري، ورمز بدء لا يعرفه إلا أنت، ورابط تشاركه مع أهلك، وزر طوارئ يصل لفريق داري فوراً.</T>
      </Card>

      <Modal visible={picking !== null} animationType="slide" onRequestClose={() => setPicking(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }}>
          <View style={[styles.row, { padding: 14, gap: 10 }]}>
            <Pressable onPress={() => setPicking(null)} accessibilityRole="button" accessibilityLabel="إغلاق" style={{ padding: 8 }}>
              <Icon name="close" size={22} color={colors.ivory} />
            </Pressable>
            <T style={{ color: colors.ivory, fontFamily: fonts.bold, flex: 1 }}>{picking === 'pickup' ? 'حرّك الخريطة إلى نقطة الانطلاق' : 'حرّك الخريطة إلى وجهتك'}</T>
          </View>
          <View style={{ flex: 1 }}>
            {picking && (
              <CityMapView
                mode="pick"
                point={(picking === 'pickup' ? pickup : dropoff)?.location ?? pickup?.location ?? location?.point ?? null}
                onPicked={(p) => {
                  haptic.success();
                  const spot = { text: picking === 'pickup' ? 'نقطة الانطلاق المحددة' : 'الوجهة المحددة', location: p };
                  if (picking === 'pickup') setPickup(spot);
                  else setDropoff(spot);
                  setPicking(null);
                }}
              />
            )}
          </View>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

function PlaceRow({ dot, label, value, onPress, strong }: { dot: string; label: string; value: string; onPress: () => void; strong?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} style={({ pressed }) => [styles.row, { gap: 12, padding: 14, minHeight: 60, backgroundColor: pressed ? colors.ivory : colors.white }]}>
      <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: dot, marginStart: 4 }} />
      <View style={{ flex: 1 }}>
        <T variant="small">{label}</T>
        <T style={{ fontFamily: strong ? fonts.bold : fonts.medium, color: strong ? colors.goldDeep : colors.ink }} numberOfLines={1}>{value}</T>
      </View>
      <Icon name="pin" size={18} color={colors.muted} />
    </Pressable>
  );
}

function VehicleOption({ o, active, onPress }: { o: RideQuoteOption; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={[styles.row, { gap: 12, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: active ? colors.gold : colors.sand, backgroundColor: active ? '#EBD59633' : colors.white }]}
    >
      <Icon name={o.vehicleType === 'moto' ? 'bike' : 'car'} size={26} color={colors.navy} />
      <View style={{ flex: 1 }}>
        <T variant="label">{VEHICLE_LABEL[o.vehicleType]}</T>
        <T variant="small">{VEHICLE_HINT[o.vehicleType]}</T>
        <T variant="small" style={{ color: o.nearby ? colors.success : colors.muted }}>{o.etaMinutes !== null ? `أقرب سائق على بعد ${o.etaMinutes} د` : 'لا سائقين قريبين الآن'}</T>
      </View>
      <T style={{ fontFamily: fonts.display, fontSize: 18, color: colors.navy }}>{money(o.fare)}</T>
    </Pressable>
  );
}

// ── The trip ────────────────────────────────────────────────────────────────────────────────────

function Trip({ ride, onChange, onDone }: { ride: Ride; onChange: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const d = ride.driver;
  const live = !ENDED.includes(ride.status);
  const cancellable = ride.status === 'searching' || ride.status === 'accepted' || ride.status === 'arrived';

  const run = async (p: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await p;
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const share = () => void Share.share({ message: `أتابع رحلتي مع داري GO، تابعها مباشرة: ${webBase()}/ride/${ride.shareToken}` });
  const sos = () =>
    confirmAction('طوارئ', 'سنُبلغ فريق داري فوراً بموقع رحلتك. هل تريد أيضاً الاتصال بالشرطة (112)؟', 'أبلغ داري واتصل', () => {
      void run(api.post(`/rides/${ride.id}/sos`, {}));
      void Linking.openURL('tel:112');
    });

  return (
    <View style={{ flex: 1, backgroundColor: colors.ivory }}>
      {live && ride.shareToken && (
        <View style={{ height: '42%' }}>
          <LiveMap of="ride" token={ride.shareToken} />
        </View>
      )}
      <Screen>
        <View style={[styles.night, { gap: 6 }]}>
          <T style={{ color: colors.champagne, fontFamily: fonts.display, fontSize: 24, lineHeight: 34 }}>{RIDE_STATUS_LABEL[ride.status]}</T>
          {ride.status === 'searching' && <T style={{ color: '#F6F0E0CC' }}>نرسل طلبك لأقرب السائقين ونوسّع البحث تدريجياً{ride.searchEndsIn ? ` · ${ride.searchEndsIn} ث` : ''}</T>}
          {ride.status === 'no_drivers' && <T style={{ color: '#F6F0E0CC' }}>كل السائقين القريبين مشغولون. جرّب بعد دقائق أو اختر مركبة أخرى.</T>}
          {ride.status === 'cancelled' && <T style={{ color: '#F6F0E0CC' }}>{ride.cancelReason ?? ''}</T>}
          <T style={{ color: '#F6F0E0B3' }} numberOfLines={2}>{ride.pickup.text} ← {ride.dropoff.text}</T>
          <View style={[styles.row, { gap: 8 }]}>
            <Badge label={`${VEHICLE_LABEL[ride.vehicleType]} · ${money(ride.fare)}`} tone="gold" />
            <Badge label={RIDE_PAYMENT_LABEL[ride.payment]} tone="navy" />
          </View>
        </View>

        {d && live && (
          <Card style={{ gap: 10 }}>
            <View style={[styles.row, { gap: 12 }]}>
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="car" size={26} color={colors.champagne} />
              </View>
              <View style={{ flex: 1 }}>
                <T variant="label">{d.name}{d.rating !== null ? ` · ★ ${d.rating}` : ''}</T>
                <T variant="small">{d.vehicle.make} {d.vehicle.model} · {d.vehicle.color} · {d.trips} مشوار</T>
              </View>
              <View style={{ borderWidth: 2, borderColor: colors.navy, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{d.vehicle.plate}</T>
              </View>
            </View>
            {(ride.status === 'accepted' || ride.status === 'arrived') && ride.pin && (
              <View style={{ backgroundColor: '#EBD59640', borderRadius: 14, padding: 12, alignItems: 'center', gap: 2 }}>
                <T variant="small">رمز البدء: أعطه للسائق عند الركوب فقط</T>
                <T style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 46, letterSpacing: 8, color: colors.navy }}>{ride.pin}</T>
              </View>
            )}
            <View style={[styles.row, { gap: 8 }]}>
              <Button small title="اتصال" variant="secondary" style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${d.phone}`)} />
              <Button small title="شارك رحلتك" variant="secondary" style={{ flex: 1 }} onPress={share} />
            </View>
          </Card>
        )}

        {live && ride.status !== 'searching' && (
          <Button title={ride.sos ? 'تم إبلاغ فريق داري ✓' : '🚨 طوارئ'} variant="danger" disabled={ride.sos} onPress={sos} />
        )}

        {ride.status === 'completed' && <RateCard ride={ride} onDone={onDone} />}

        {cancellable && !canceling && <Button title="إلغاء المشوار" variant="ghost" onPress={() => setCanceling(true)} />}
        {canceling && (
          <Card style={{ gap: 10 }}>
            <T variant="label">لماذا تلغي؟</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CANCEL_REASONS.map((r) => <Chip key={r} label={r} onPress={() => void run(api.post(`/rides/${ride.id}/cancel`, { reason: r }))} />)}
            </View>
            <Button small title="تراجع، أكمل المشوار" variant="ghost" onPress={() => setCanceling(false)} />
          </Card>
        )}
        <ErrorText message={error} />
        {(ride.status === 'no_drivers' || ride.status === 'cancelled') && <Button title="اطلب مشواراً جديداً" loading={busy} onPress={onDone} />}
      </Screen>
    </View>
  );
}

function RateCard({ ride, onDone }: { ride: Ride; onDone: () => void }) {
  const [stars, setStars] = useState(ride.myRating ?? 0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    try {
      await api.post(`/rides/${ride.id}/rate`, { stars, comment: comment.trim() || undefined });
      haptic.success();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Card style={{ gap: 10, alignItems: 'stretch' }}>
      <T variant="label">وصلت بالسلامة 🎉</T>
      <T variant="muted">
        {ride.payment === 'wallet' ? `دُفع ${money(ride.fare)} من محفظتك.` : `الأجرة ${money(ride.fare)} نقداً.`}
        {ride.change ? ` وأضاف السائق الفكة ${money(ride.change)} لمحفظتك.` : ''}
      </T>
      {ride.myRating === null ? (
        <>
          <T variant="label">كيف كان {ride.driver?.name ?? 'السائق'}؟</T>
          <View style={[styles.row, { gap: 6, justifyContent: 'center' }]}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setStars(n)} accessibilityRole="button" accessibilityLabel={`${n} نجوم`} style={{ padding: 4 }}>
                <Icon name="star" size={36} color={n <= stars ? colors.gold : colors.sand} />
              </Pressable>
            ))}
          </View>
          {stars > 0 && stars < 4 && <Input placeholder="ما الذي يمكن تحسينه؟" value={comment} onChangeText={setComment} maxLength={300} />}
          <ErrorText message={error} />
          <Button title="إرسال التقييم" disabled={!stars} onPress={() => void send()} />
        </>
      ) : (
        <Button title="تم" onPress={onDone} />
      )}
    </Card>
  );
}

// ── Booking ahead ───────────────────────────────────────────────────────────────────────────────

/** Half-hour slots for a day (0 = today), from 30 minutes from now, 6:00 to 23:30. */
function scheduleSlots(dayOffset: number): number[] {
  const start = new Date();
  start.setDate(start.getDate() + dayOffset);
  start.setHours(6, 0, 0, 0);
  const earliest = Date.now() + RIDE_SCHEDULE.minMinutesAhead * 60_000;
  return Array.from({ length: 36 }, (_, i) => start.getTime() + i * 30 * 60_000).filter((t) => t >= earliest);
}

const clock = (t: number) => new Date(t).toLocaleTimeString('ar-SY', { hour: 'numeric', minute: '2-digit' });
const dayName = (iso: string) => {
  const d = new Date(iso);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  return diff === 0 ? 'اليوم' : diff === 1 ? 'غداً' : d.toLocaleDateString('ar-SY', { weekday: 'long' });
};
