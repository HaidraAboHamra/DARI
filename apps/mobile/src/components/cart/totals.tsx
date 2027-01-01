import { DELIVERY_OFFER_LABEL, type OrderQuote } from '@dari/contracts';
import { minutesText, money, number } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { T } from '@/components/ui';
import { colors, fonts, touch } from '@/theme';

interface Props {
  quote: OrderQuote | undefined;
  /** What the phone counted, until the server answers. */
  subtotal: number;
  delivery: boolean;
  /** Whether the place is a point on the map. */
  pinned: boolean;
  later: boolean;
}

/** What is paid and why, as the server priced it. */
export function Totals({ quote: q, subtotal, delivery, pinned, later }: Props) {
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
      <Row label="المجموع" value={money(q?.subtotal ?? subtotal)} />
      {q && q.discount > 0 && <Row label="الخصم" value={`− ${money(q.discount)}`} color={colors.success} />}
      {q && delivery && (
        <>
          <Row label={`التوصيل${q.distanceKm !== null ? ` (${number(q.distanceKm)} كم)` : ''}`} was={q.deliveryWas > q.deliveryFee ? money(q.deliveryWas) : undefined} value={q.deliveryFee === 0 ? 'مجاني' : money(q.deliveryFee)} color={q.deliveryFee === 0 ? colors.success : undefined} />
          {q.deliveryOffer && <T variant="small" style={{ color: colors.success, alignSelf: 'flex-end' }}>{DELIVERY_OFFER_LABEL[q.deliveryOffer]}</T>}
        </>
      )}
      <View style={{ height: 1, backgroundColor: colors.sand, marginVertical: 4 }} />
      <Row label="الإجمالي" value={q ? money(q.total) : '…'} bold />
      {q && !later && q.isOpen && (
        <T variant="muted">
          {delivery ? 'يصلك' : 'يجهز'} خلال نحو {minutesText(q.etaMinutes)}{delivery && !pinned ? '، والأجرة أدق إن حددت مكانك على الخريطة' : ''}.
        </T>
      )}
      {q && q.points > 0 && <T variant="muted">تكسب {number(q.points)} نقطة بعد استلامه.</T>}
      {q && q.plusWouldSave > 0 && (
        <Pressable accessibilityRole="link" onPress={() => router.push('/rewards')} style={{ minHeight: touch, justifyContent: 'center' }}>
          <T style={{ color: colors.goldDeep, fontFamily: fonts.bold, textDecorationLine: 'underline' }}>مع داري بلس توفّر {money(q.plusWouldSave)} في هذا التوصيل</T>
        </Pressable>
      )}
    </View>
  );
}

function Row({ label, value, was, color, bold }: { label: string; value: string; was?: string; color?: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T style={{ flex: 1, color: color ?? (bold ? colors.navy : colors.muted), fontFamily: bold ? fonts.bold : fonts.regular, ...(bold && { fontSize: 18 }) }}>{label}</T>
      {was && <T variant="muted" style={{ textDecorationLine: 'line-through' }}>{was}</T>}
      <T style={{ color: color ?? colors.navy, fontFamily: bold ? fonts.bold : fonts.medium, ...(bold && { fontSize: 18 }) }}>{value}</T>
    </View>
  );
}
