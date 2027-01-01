import { type Order, type Page, TERMINAL_ORDER_STATUSES } from '@dari/contracts';
import { dayAndClock, money, ORDER_STATUS_LABEL, timeAgo } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrandList } from '@/components/delivery/errand-list';
import { RideList } from '@/components/rides/ride-list';
import { Badge, Button, Card, Empty, Loading, Screen, Section, styles, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useMyErrands } from '@/lib/errands';
import { useApi } from '@/lib/query';
import { useMyRides } from '@/lib/rides';
import { colors } from '@/theme';

export default function Orders() {
  const { user } = useAuth();
  const orders = useApi<Page<Order>>(user ? '/orders' : null, { limit: 30 }, { refetchInterval: 20_000 });
  const errands = useMyErrands();
  const shop = orders.data?.items ?? [];
  const sent = errands.data?.items ?? [];
  const rides = useMyRides();
  const trips = rides.data?.items ?? [];
  const mixed = [shop, sent, trips].filter((list) => list.length > 0).length > 1;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ivory }}>
      <Screen refreshing={orders.isRefetching} onRefresh={() => void Promise.all([orders.refetch(), errands.refetch(), rides.refetch()])}>
        <T variant="display">طلباتي</T>
        {!user ? (
          <Empty title="سجّل دخولك لمتابعة طلباتك"><Button title="دخول" onPress={() => router.push('/login')} /></Empty>
        ) : orders.isLoading || errands.isLoading || rides.isLoading ? (
          <Loading />
        ) : (
          <>
            {!shop.length && !sent.length && !trips.length && <Empty title="لا توجد طلبات بعد"><Button title="اطلب أي شيء" onPress={() => router.push('/delivery')} /></Empty>}
            {sent.length > 0 && <Group title={mixed ? 'مع المندوب' : null}><ErrandList tasks={sent} /></Group>}
            {trips.length > 0 && <Group title={mixed ? 'مشاويري' : null}><RideList rides={trips} /></Group>}
            {shop.length > 0 && (
              <Group title={mixed ? 'من المحلات' : null}>
                {shop.map((o) => (
                  <Card key={o.id} onPress={() => router.push(`/orders/${o.id}`)} style={[styles.row, { justifyContent: 'space-between' }] as never}>
                    <View style={{ flex: 1 }}>
                      <T variant="label">{o.businessName}</T>
                      <T variant="muted">{o.scheduledFor && !TERMINAL_ORDER_STATUSES.has(o.status) ? `الموعد: ${dayAndClock(o.scheduledFor)}` : timeAgo(o.createdAt)}</T>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Badge label={ORDER_STATUS_LABEL[o.status]} tone={o.status === 'delivered' || o.status === 'picked_up' ? 'success' : o.status === 'cancelled' || o.status === 'rejected' ? 'danger' : 'gold'} />
                      <T variant="label" style={{ fontSize: 14 }}>{money(o.total, o.currency)}</T>
                    </View>
                  </Card>
                ))}
              </Group>
            )}
          </>
        )}
        {user && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="حجوزاتي" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push('/bookings')} />
            <Button title="تذاكري" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push('/tickets')} />
            <Button title="خدماتي" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push('/services')} />
          </View>
        )}
      </Screen>
    </SafeAreaView>
  );
}

/** A heading only when more than one kind is on the screen. */
const Group = ({ title, children }: { title: string | null; children: ReactNode }) => (title ? <Section title={title}>{children}</Section> : children);
