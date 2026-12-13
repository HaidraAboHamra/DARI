import {
  type DriverHome,
  type DriverPlanId,
  type GeoPoint,
  type Ride,
  RIDE_DRIVER_NEXT,
  RIDE_DRIVER_STATUS_LABEL,
  RIDE_PAYMENT_LABEL,
  RIDE_STATUS_LABEL,
  type RideOffer,
  VEHICLE_LABEL,
  VEHICLE_TYPES,
  type VehicleType,
} from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import * as Location from 'expo-location';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useLocation } from '@/lib/location';
import { newId } from '@/lib/pos/ids';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

const PING_MS = 5000;
const digits = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0;
const pct = (bps: number) => `${bps / 100}%`;
const directions = (p: GeoPoint) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

/** Where the phone is now; the last saved point when the GPS cannot answer (web preview, indoors). */
async function here(fallback: GeoPoint | null): Promise<GeoPoint | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.granted) {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { lat: pos.coords.latitude, lng: pos.coords.longitude };
    }
  } catch {
    /* fall back below */
  }
  return fallback;
}

/** «داري GO للسائقين»: join, go online, take offers, drive the trip, earnings and subscription. */
export default function Drive() {
  const { user } = useAuth();
  const q = useApi<DriverHome>(user ? '/driver' : null, undefined, { refetchInterval: 4000 });
  const { location, locate } = useLocation();
  const fallback = useRef<GeoPoint | null>(location?.point ?? null);
  fallback.current = location?.point ?? fallback.current;
  const d = q.data?.driver;
  const online = !!d?.online;
  const offerIds = (q.data?.offers ?? []).map((o) => o.id).join(',');
  const seen = useRef('');

  // Heartbeat while online: where the driver is (offers depend on it; the rider sees the car move).
  useEffect(() => {
    if (!online) return;
    let stopped = false;
    const tick = async () => {
      const p = await here(fallback.current);
      if (p && !stopped) await api.post('/driver/ping', p).catch(() => undefined);
    };
    void tick();
    const t = setInterval(() => void tick(), PING_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [online]);

  // A new offer: buzz.
  useEffect(() => {
    if (offerIds && offerIds !== seen.current) haptic.success();
    seen.current = offerIds;
  }, [offerIds]);

  if (!user) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'داري GO للسائقين' }} />
        <Empty title="اربح من سيارتك أو دراجتك" hint="ادخل برقم موبايلك وسجّل مركبتك.">
          <Button title="تسجيل الدخول" onPress={() => router.push('/login')} />
        </Empty>
      </Screen>
    );
  }
  if (!q.data) return <Loading />;
  const refresh = () => void q.refetch();

  return (
    <Screen refreshing={q.isRefetching} onRefresh={refresh}>
      <Stack.Screen options={{ title: 'داري GO للسائقين' }} />
      {!d || d.status === 'rejected' ? (
        <Apply note={d?.status === 'rejected' ? d.note : null} onDone={refresh} />
      ) : d.status === 'pending' ? (
        <Card style={{ gap: 8 }}>
          <Badge label="قيد المراجعة" tone="gold" />
          <T variant="label">استلمنا طلبك: {VEHICLE_LABEL[d.vehicle.type]} {d.vehicle.make} {d.vehicle.model} · {d.vehicle.plate}</T>
          <T variant="muted">يراجع فريق داري بياناتك خلال يوم عمل، وقد نتصل بك لمعاينة المركبة. يصلك إشعار عند الاعتماد.</T>
        </Card>
      ) : d.status === 'suspended' ? (
        <Card style={{ gap: 8 }}>
          <Badge label="موقوف" tone="danger" />
          <T variant="muted">{d.note ?? 'حسابك كسائق موقوف مؤقتاً. تواصل مع دعم داري.'}</T>
        </Card>
      ) : (
        <>
          <View style={[styles.night, { gap: 10 }]}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <T style={{ color: online ? '#8FD6AE' : '#F6F0E0B3', fontFamily: fonts.bold }}>{online ? '● متصل: تصلك المشاوير القريبة' : '○ غير متصل'}</T>
                <T style={{ color: '#F6F0E0B3', fontSize: 13 }}>{VEHICLE_LABEL[d.vehicle.type]} · {d.vehicle.plate}{d.rating !== null ? ` · ★ ${d.rating}` : ''} · {number(d.trips)} مشوار</T>
              </View>
              {d.plan && <Badge label="مشترك" tone="gold" />}
            </View>
            <OnlineToggle online={online} disabled={!!d.activeRide} locate={async () => (await locate())?.point ?? fallback.current} onDone={refresh} />
            <View style={[styles.row, { justifyContent: 'space-around' }]}>
              <Stat label="مشاوير اليوم" value={number(d.today.trips)} />
              <Stat label="أجور اليوم" value={money(d.today.fares)} />
              <Stat label="عمولة داري" value={money(d.today.commission)} />
            </View>
            <View style={[styles.row, { gap: 8 }]}>
              <T style={{ color: d.balance < 0 ? '#F2A28F' : colors.champagne, flex: 1 }}>
                المحفظة {money(d.balance)}{d.balance < 0 ? ` · المتاح للعمولات ${money(d.creditLimit + d.balance)}` : ''}
              </T>
              <Button small title="المحفظة" variant="onNight" onPress={() => router.push('/wallet')} />
            </View>
          </View>

          {d.activeRide ? (
            <ActiveRide ride={d.activeRide} onChange={refresh} />
          ) : (
            <Section title={`مشاوير قريبة (${q.data.offers.length})`}>
              {!online ? (
                <T variant="muted">اتصل لتبدأ باستقبال المشاوير القريبة منك.</T>
              ) : q.data.offers.length === 0 ? (
                <T variant="muted">لا مشاوير قريبة الآن. تصلك فور طلبها، فابقَ التطبيق مفتوحاً.</T>
              ) : (
                q.data.offers.map((o) => <OfferCard key={o.id} o={o} onChange={refresh} />)
              )}
            </Section>
          )}

          <Plans home={q.data} onDone={refresh} />
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <T style={{ color: colors.champagne, fontFamily: fonts.display, fontSize: 18, lineHeight: 26 }}>{value}</T>
      <T style={{ color: '#F6F0E0B3', fontSize: 12 }}>{label}</T>
    </View>
  );
}

function OnlineToggle({ online, disabled, locate, onDone }: { online: boolean; disabled: boolean; locate: () => Promise<GeoPoint | null>; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = await locate();
      if (!p) throw new Error('فعّل الموقع (GPS) لتصلك المشاوير القريبة منك');
      await api.post('/driver/ping', { ...p, online: !online });
      haptic.success();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button title={online ? 'قطع الاتصال' : 'اتصل وابدأ العمل'} variant={online ? 'onNight' : 'primary'} loading={busy} disabled={disabled || busy} onPress={() => void toggle()} />
      {error && <T style={{ color: '#F2A28F' }}>{error}</T>}
    </>
  );
}

function OfferCard({ o, onChange }: { o: RideOffer; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (p: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await p;
      haptic.success();
      onChange();
    } catch (err) {
      setError(errorMessage(err));
      onChange();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 8, borderColor: colors.gold, borderWidth: 2 }}>
      <View style={styles.row}>
        <T style={{ fontFamily: fonts.display, fontSize: 24, lineHeight: 34, color: colors.navy, flex: 1 }}>{money(o.fare)}</T>
        <Badge label={RIDE_PAYMENT_LABEL[o.payment]} tone={o.payment === 'wallet' ? 'success' : 'neutral'} />
      </View>
      <T variant="small">لك {money(o.fare - o.commission)} بعد عمولة داري {money(o.commission)}</T>
      <T>📍 على بعد {o.pickupKm} كم: {o.pickup.text}</T>
      <T>🏁 {o.dropoff.text} · {o.distanceKm} كم · {o.minutes} د</T>
      {o.riderRating !== null && <T variant="small">تقييم الراكب ★ {o.riderRating}</T>}
      {o.note && <T variant="small">ملاحظة: {o.note}</T>}
      <ErrorText message={error} />
      <View style={[styles.row, { gap: 8 }]}>
        <Button title="اقبل المشوار" loading={busy} style={{ flex: 2 }} onPress={() => void run(api.post(`/driver/rides/${o.id}/accept`, {}))} />
        <Button title="تجاهل" variant="ghost" disabled={busy} style={{ flex: 1 }} onPress={() => void run(api.post(`/driver/rides/${o.id}/decline`, {}))} />
      </View>
    </Card>
  );
}

function ActiveRide({ ride, onChange }: { ride: Ride; onChange: () => void }) {
  const [pin, setPin] = useState('');
  const [change, setChange] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = RIDE_DRIVER_NEXT[ride.status];
  const toPickup = ride.status === 'accepted' || ride.status === 'arrived';
  const run = async (p: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await p;
      haptic.success();
      setPin('');
      setChange('');
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const advance = () =>
    next &&
    void run(
      api.post(`/driver/rides/${ride.id}/advance`, {
        status: next.status,
        ...(next.status === 'in_progress' && { pin }),
        ...(next.status === 'completed' && ride.payment === 'cash' && digits(change) > 0 && { change: digits(change) }),
      }),
    );
  const cancel = () =>
    confirmAction('الاعتذار عن المشوار', 'سيعود المشوار للبحث عن سائق آخر، وتُرجع العمولة المحجوزة لمحفظتك.', 'اعتذر', () => void run(api.post(`/rides/${ride.id}/cancel`, { reason: 'اعتذار السائق' })));

  return (
    <Card style={{ gap: 10, borderColor: colors.navy, borderWidth: 2 }}>
      <View style={styles.row}>
        <T variant="label" style={{ flex: 1 }}>{RIDE_DRIVER_STATUS_LABEL[ride.status] ?? RIDE_STATUS_LABEL[ride.status]}</T>
        <T style={{ fontFamily: fonts.display, fontSize: 20, color: colors.navy }}>{money(ride.fare)}</T>
      </View>
      <T variant="small">{RIDE_PAYMENT_LABEL[ride.payment]} · عمولة داري {money(ride.commission ?? 0)}</T>
      {ride.rider && <T>الراكب: {ride.rider.name}{ride.rider.rating !== null ? ` · ★ ${ride.rider.rating}` : ''}</T>}
      <T>📍 {ride.pickup.text}</T>
      <T>🏁 {ride.dropoff.text} · {ride.distanceKm} كم</T>
      {ride.note && <T variant="small">ملاحظة: {ride.note}</T>}
      <View style={[styles.row, { gap: 8 }]}>
        <Button small title={toPickup ? 'الطريق إلى الراكب' : 'الطريق إلى الوجهة'} variant="secondary" style={{ flex: 1 }} onPress={() => void Linking.openURL(directions(toPickup ? ride.pickup.location : ride.dropoff.location))} />
        {ride.rider?.phone ? <Button small title="اتصال" variant="secondary" style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${ride.rider!.phone}`)} /> : null}
      </View>
      {next?.status === 'in_progress' && <Input label="رمز البدء من الراكب" value={pin} onChangeText={(t) => setPin(t.replace(/[^\d]/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} placeholder="٤ أرقام" />}
      {next?.status === 'completed' && ride.payment === 'cash' && (
        <Input label="فكة للراكب في محفظته (اختياري)" value={change} onChangeText={setChange} keyboardType="number-pad" placeholder="مثلاً 2000 بدل الفكة النقدية" />
      )}
      <ErrorText message={error} />
      {next && <Button title={next.label} loading={busy} disabled={busy || (next.status === 'in_progress' && pin.length !== 4)} onPress={advance} />}
      {toPickup && <Button small title="اعتذار عن المشوار" variant="ghost" disabled={busy} onPress={cancel} />}
      <Button
        small
        title={ride.sos ? 'تم إبلاغ فريق داري ✓' : '🚨 طوارئ'}
        variant="danger"
        disabled={ride.sos}
        onPress={() => confirmAction('طوارئ', 'نُبلغ فريق داري فوراً ونتصل بالشرطة (112).', 'أبلغ واتصل', () => {
          void run(api.post(`/rides/${ride.id}/sos`, {}));
          void Linking.openURL('tel:112');
        })}
      />
    </Card>
  );
}

function Apply({ note, onDone }: { note: string | null; onDone: () => void }) {
  const [type, setType] = useState<VehicleType>('car');
  const [form, setForm] = useState({ make: '', model: '', color: '', plate: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/driver/apply', { vehicleType: type, ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) });
      haptic.success();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <View style={[styles.night, { gap: 6 }]}>
        <Icon name="car" size={30} color={colors.gold} />
        <T style={{ color: colors.ivory, fontFamily: fonts.display, fontSize: 22, lineHeight: 32 }}>اعمل مع داري GO</T>
        <T style={{ color: '#F6F0E0CC' }}>مشاوير قريبة منك بسعر ثابت، وعمولة واضحة تُخصم من محفظتك. اشترك لتدفع عمولة أقل وتصلك المشاوير أولاً. وتصبح نقطة شحن لمحافظ الركاب.</T>
      </View>
      {note && <Card><T style={{ color: colors.danger }}>لم يُقبل طلبك السابق: {note}</T></Card>}
      <Card style={{ gap: 10 }}>
        <T variant="label">نوع المركبة</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VEHICLE_TYPES.map((t) => <Chip key={t} label={VEHICLE_LABEL[t]} active={type === t} onPress={() => setType(t)} />)}
        </View>
        <Input label="الشركة" placeholder="كيا، هيونداي، هوندا…" value={form.make} onChangeText={set('make')} />
        <Input label="الطراز" placeholder="ريو، أفانتي…" value={form.model} onChangeText={set('model')} />
        <Input label="اللون" value={form.color} onChangeText={set('color')} />
        <Input label="رقم اللوحة" placeholder="حماة 123456" value={form.plate} onChangeText={set('plate')} />
        <ErrorText message={error} />
        <Button title="أرسل طلب الانضمام" loading={busy} disabled={busy || Object.values(form).some((v) => !v.trim())} onPress={() => void submit()} />
        <T variant="small">يراجع فريق داري الطلب ويتصل بك لمعاينة الرخصة والمركبة.</T>
      </Card>
    </>
  );
}

function Plans({ home, onDone }: { home: DriverHome; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const d = home.driver!;
  const subscribe = (plan: DriverPlanId, label: string, price: number) =>
    confirmAction(`اشتراك ${label}`, `يُخصم ${money(price)} من محفظتك.`, 'اشترك', () => {
      setError(null);
      api
        .post('/driver/subscribe', { plan, key: newId() })
        .then(() => {
          haptic.success();
          onDone();
        })
        .catch((err) => setError(errorMessage(err)));
    });
  return (
    <Section title="اشتراك السائق">
      {d.plan && d.planExpiresAt && <T variant="muted">اشتراكك فعّال حتى {new Date(d.planExpiresAt).toLocaleDateString('ar-SY', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</T>}
      <T variant="small">المشتركون يدفعون عمولة أقل وتصلهم المشاوير الجديدة قبل غيرهم.</T>
      {home.plans.map((p) => (
        <Card key={p.id} style={{ ...styles.row, gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T variant="label">{p.label} · {money(p.price)}</T>
            <T variant="small">عمولة {pct(p.commissionBps)} فقط لمدة {p.days} {p.days === 1 ? 'يوم' : 'أيام'}</T>
          </View>
          <Button small title={d.plan === p.id ? 'تمديد' : 'اشترك'} variant={d.plan === p.id ? 'secondary' : 'primary'} onPress={() => subscribe(p.id, p.label, p.price)} />
        </Card>
      ))}
      <ErrorText message={error} />
    </Section>
  );
}
