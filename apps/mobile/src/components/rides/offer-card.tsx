import { RIDE_PAYMENT_LABEL, type RideOffer } from '@dari/contracts';
import { minutesText, money, number } from '@dari/contracts/i18n';
import { View } from 'react-native';
import { Button, Card, Stars, T } from '@/components/ui';
import { colors, fonts, space } from '@/theme';

/** A rider nearby. The first driver who accepts takes the trip. */
export function RideOfferCard({ offer: o, busy, onAnswer }: { offer: RideOffer; busy: boolean; onAnswer(take: boolean): void }) {
  return (
    <Card style={{ gap: space(3), borderWidth: 2, borderColor: colors.gold }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.goldDeep }}>يبعد عنك {number(o.pickupKm)} كم</T>
          <T style={{ fontFamily: fonts.bold, fontSize: 24, lineHeight: 36, color: colors.navy }}>{money(o.fare)}</T>
          <T variant="muted">{RIDE_PAYMENT_LABEL[o.payment]} · عمولة داري {money(o.commission)}</T>
        </View>
        {o.riderRating !== null && (
          <View style={{ alignItems: 'center' }}>
            <T variant="small">الراكب</T>
            <Stars value={o.riderRating} />
          </View>
        )}
      </View>
      <View style={{ gap: 4 }}>
        <T><T variant="muted">من </T>{o.pickup.text}</T>
        <T><T variant="muted">إلى </T>{o.dropoff.text}</T>
        <T><T variant="muted">الطريق </T><T style={{ fontFamily: fonts.bold, color: colors.navy }}>{number(o.distanceKm)} كم، نحو {minutesText(o.minutes)}</T></T>
        {o.note && <T style={{ backgroundColor: '#EBD5964D', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>{o.note}</T>}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 2, height: 58 }} title="أقبل" disabled={busy} onPress={() => onAnswer(true)} />
        <Button style={{ flex: 1, height: 58 }} title="أعتذر" variant="secondary" disabled={busy} onPress={() => onAnswer(false)} />
      </View>
    </Card>
  );
}
