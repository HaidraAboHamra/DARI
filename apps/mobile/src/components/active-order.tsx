import { type DeliveryTask, deliveryHeadline, isLiveDelivery, isRideActive, type Order, type OrderKind, type Page, RIDE_HEADLINE, TERMINAL_ORDER_STATUSES } from '@dari/contracts';
import { dayAndClock, DELIVERY_TYPE_LABEL, ORDER_STATUS_LABEL } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { ORDER_ICON } from '@/components/delivery/order-tiles';
import { Icon, type IconName } from '@/components/icons';
import { T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useMyErrands } from '@/lib/errands';
import { useApi } from '@/lib/query';
import { useMyRides } from '@/lib/rides';
import { colors, fonts, radius } from '@/theme';

/** «طلبك في الطريق»: what is under way, one tap to tracking (UX study P1-8). */
export function ActiveOrderBanner() {
  const { user } = useAuth();
  const orders = useApi<Page<Order>>(user ? '/orders' : null, { limit: 5 }, { refetchInterval: 20_000 });
  const errands = useMyErrands();
  const rides = useMyRides();
  const order = orders.data?.items.find((o) => !TERMINAL_ORDER_STATUSES.has(o.status));
  const errand = errands.data?.items.find((t) => isLiveDelivery(t.status));
  const ride = rides.data?.items.find((r) => isRideActive(r.status)) ?? rides.data?.items.find((r) => r.status === 'scheduled');
  if (!order && !errand && !ride) return null;
  return (
    <View style={{ gap: 10 }}>
      {ride && <Line icon="car" title={ride.status === 'scheduled' && ride.scheduledAt ? `مشوارك: ${dayAndClock(ride.scheduledAt)}` : RIDE_HEADLINE[ride.status]} text={`إلى ${ride.dropoff.text} · تابعه`} href={`/rides/${ride.id}`} />}
      {errand && <Line icon={errandIcon(errand)} title={errand.scheduledFor && errand.status === 'requested' ? `الموعد: ${dayAndClock(errand.scheduledFor)}` : deliveryHeadline(errand)} text={`${DELIVERY_TYPE_LABEL[errand.type]} · تابعها`} href={`/deliveries/${errand.id}`} />}
      {order && <Line icon="bike" title={ORDER_STATUS_LABEL[order.status]} text={`طلبك من ${order.businessName} · تتبّع الطلب`} href={`/orders/${order.id}`} />}
    </View>
  );
}

const errandIcon = (t: DeliveryTask): IconName => (t.type in ORDER_ICON ? ORDER_ICON[t.type as OrderKind] : 'bike');

function Line({ icon, title, text, href }: { icon: IconName; title: string; text: string; href: string }) {
  return (
    <Pressable
      onPress={() => router.push(href as never)}
      accessibilityRole="button"
      accessibilityLabel={`${title}، ${text}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.gold, borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 12, opacity: pressed ? 0.9 : 1 })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={22} color={colors.champagne} />
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{title}</T>
        <T style={{ fontSize: 14, lineHeight: 22, color: colors.navy }}>{text}</T>
      </View>
      <Icon name="chevron" size={20} color={colors.navy} />
    </Pressable>
  );
}
