import { draftOf, EMPTY_PLACE, type PlaceDraft, type Ride, RIDE_PAYMENT_LABEL, type RidePayment, ridePlace, type RideQuote, RIDE_TRIP_KM, type SavedAddress, VEHICLE_HINT, VEHICLE_LABEL, type VehicleType } from '@dari/contracts';
import { dayAndClock, minutesText, money, number } from '@dari/contracts/i18n';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PlaceField } from '@/components/delivery/place-field';
import { WhenField } from '@/components/delivery/when-field';
import { Icon } from '@/components/icons';
import { PlanMap } from '@/components/live-map';
import { Button, Card, ErrorText, Input, Segments, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { config } from '@/lib/config';
import { haptic } from '@/lib/haptics';
import { newId } from '@/lib/pos/ids';
import { refreshRides, VEHICLE_ICON } from '@/lib/rides';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space } from '@/theme';

/** Cars come and go while the rider decides. */
const FRESH_MS = 20_000;

interface Props {
  addresses: SavedAddress[];
  recent: PlaceDraft[];
  /** «اطلب المشوار نفسه»: the same trip, ready to send. */
  again: Ride | null;
  onSent(ride: Ride): void;
}

/** From, to, which car: the fare is known before anything is sent. */
export function RideForm({ addresses, recent, again, onSent }: Props) {
  const [from, setFrom] = useState<PlaceDraft>(again ? draftOf(again.pickup) : EMPTY_PLACE);
  const [to, setTo] = useState<PlaceDraft>(again ? draftOf(again.dropoff) : EMPTY_PLACE);
  const [vehicle, setVehicle] = useState<VehicleType>(again?.vehicleType ?? 'car');
  const [payment, setPayment] = useState<RidePayment>(again?.payment ?? 'cash');
  const [when, setWhen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [key] = useState(newId);
  const { busy, error, run } = useAction();

  const trip = from.location && to.location ? JSON.stringify({ pickup: from.location, dropoff: to.location }) : null;
  const price = useQuery({
    queryKey: ['/rides/quote', trip],
    queryFn: () => api.post<RideQuote>('/rides/quote', JSON.parse(trip!) as object),
    enabled: trip !== null,
    staleTime: 0,
    refetchInterval: FRESH_MS,
  });
  // Back from topping up the wallet.
  const { refetch } = price;
  useFocusEffect(useCallback(() => void (trip !== null && refetch()), [trip, refetch]));

  const q = price.data;
  const chosen = q?.options.find((o) => o.vehicleType === vehicle) ?? q?.options[0];
  const near = !!q && q.distanceKm < RIDE_TRIP_KM.min;
  const far = !!q && q.distanceKm > RIDE_TRIP_KM.max;
  const short = payment === 'wallet' && !!q && !!chosen && q.walletBalance < chosen.fare;

  const send = () =>
    void run(async () => {
      const ride = await api.post<Ride>('/rides', {
        city: config.city,
        pickup: ridePlace(from, 'pickup'),
        dropoff: ridePlace(to, 'dropoff'),
        vehicleType: chosen!.vehicleType,
        payment,
        ...(note.trim() && { note: note.trim() }),
        ...(when && { scheduledAt: when }),
        key,
      });
      haptic.success();
      refreshRides();
      onSent(ride);
    });

  return (
    <View style={{ gap: space(4) }}>
      <Card style={{ gap: space(5) }}>
        <PlaceField label="من أين؟" placeholder="مكانك: الحي، الشارع، أقرب معلم" value={from} onChange={setFrom} addresses={addresses} onMap here />
        <PlaceField label="إلى أين؟" placeholder="اسم المكان أو الحي" value={to} onChange={setTo} addresses={addresses} recent={recent} onMap canSave />
      </Card>

      {!trip && <T variant="muted">حدّد المكانين على الخريطة لترى السعر ووقت وصول السيارة قبل أن تطلب.</T>}
      {trip && !q && !price.isError && <T variant="muted" accessibilityLiveRegion="polite">نحسب الأجرة ونبحث عن السيارات القريبة…</T>}
      {trip && !q && price.isError && (
        <View style={{ gap: space(2), alignItems: 'flex-start' }}>
          <ErrorText message={errorMessage(price.error)} />
          <Button small variant="secondary" title="إعادة المحاولة" onPress={() => void refetch()} />
        </View>
      )}
      {(near || far) && <ErrorText message={near ? 'الوجهة قريبة جداً من مكانك. حرّك الدبوس إلى وجهتك.' : `الوجهة أبعد من ${number(RIDE_TRIP_KM.max)} كم.`} />}

      {q && chosen && !near && !far && (
        <>
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <View style={{ height: 210 }}>
              <PlanMap from={from.location!} to={to.location!} cars={chosen.cars} vehicle={chosen.vehicleType} />
            </View>
            <T variant="muted" style={{ padding: space(4) }}>
              <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{number(q.distanceKm)} كم</T> · نحو {minutesText(q.minutes)} · السعر ثابت لا يتغيّر في الطريق
            </T>
            <View accessibilityRole="radiogroup" accessibilityLabel="أي سيارة؟">
              {q.options.map((o) => {
                const on = o === chosen;
                const eta = o.etaMinutes === null ? 'لا سيارة قريبة الآن' : `تصلك خلال ${minutesText(o.etaMinutes)}`;
                return (
                  <Pressable
                    key={o.vehicleType}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${VEHICLE_LABEL[o.vehicleType]}، ${money(o.fare)}، ${eta}`}
                    onPress={() => {
                      haptic.select();
                      setVehicle(o.vehicleType);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.sand, borderStartWidth: 4, borderStartColor: on ? colors.gold : 'transparent', backgroundColor: on ? '#EBD59640' : 'transparent' }}
                  >
                    <Icon name={VEHICLE_ICON[o.vehicleType]} size={34} color={colors.goldDeep} />
                    <View style={{ flex: 1 }}>
                      <T variant="label">{VEHICLE_LABEL[o.vehicleType]}</T>
                      <T variant="small">{VEHICLE_HINT[o.vehicleType]}</T>
                      <T style={{ fontSize: 14, lineHeight: 22, fontFamily: o.etaMinutes === null ? fonts.regular : fonts.bold, color: o.etaMinutes === null ? colors.muted : colors.success }}>{eta}</T>
                    </View>
                    <T style={{ fontFamily: fonts.bold, fontSize: 18, lineHeight: 28, color: colors.navy }}>{money(o.fare)}</T>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          <Card style={{ gap: space(5) }}>
            <View style={{ gap: space(2) }}>
              <T variant="label" style={{ fontSize: 14 }}>متى؟</T>
              <WhenField value={when} onChange={setWhen} />
              {when && <T variant="muted">نبحث عن سائق قبل الموعد بعشر دقائق، ونُعلمك فور قبوله.</T>}
            </View>
            <View style={{ gap: space(2) }}>
              <T variant="label" style={{ fontSize: 14 }}>كيف تدفع؟</T>
              <Segments label="طريقة الدفع" value={payment} options={[['cash', RIDE_PAYMENT_LABEL.cash], ['wallet', RIDE_PAYMENT_LABEL.wallet]]} onChange={setPayment} />
              {payment === 'wallet' && <T variant="muted" style={short ? { color: colors.danger } : undefined}>رصيدك {money(q.walletBalance)}. {short ? '' : 'تُخصم الأجرة عند الوصول.'}</T>}
              {short && <Button small variant="secondary" title="اشحن محفظتك" style={{ alignSelf: 'flex-start', paddingHorizontal: 20 }} onPress={() => router.push('/wallet')} />}
            </View>
            <Input label="ملاحظة للسائق (اختياري)" placeholder="أمام الصيدلية، معي أغراض…" maxLength={200} value={note} onChangeText={setNote} />
            {chosen.etaMinutes === null && !when && <T style={{ color: colors.goldDeep }}>لا سيارة متصلة قربك الآن. أرسل طلبك ونبحث دقيقتين، أو احجزه لموعد.</T>}
            <ErrorText message={error} />
            <Button title={when ? `احجز ${dayAndClock(when)} · ${money(chosen.fare)}` : `اطلب ${VEHICLE_LABEL[chosen.vehicleType]} · ${money(chosen.fare)}`} loading={busy} disabled={short} onPress={send} />
          </Card>
        </>
      )}
    </View>
  );
}
