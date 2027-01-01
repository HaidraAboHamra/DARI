import type { DeliveryTask } from '@dari/contracts';
import { DELIVERY_TYPE_LABEL, money, timeAgo } from '@dari/contracts/i18n';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { DeliveryTracker } from '@/components/delivery/tracker';
import { Card, Empty, Loading, Screen, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

/** One errand, from the search for a courier to the door. */
export default function DeliveryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loggedIn = useRequireLogin();
  const { user } = useAuth();
  const q = useApi<DeliveryTask>(loggedIn ? `/deliveries/${id}` : null);
  const t = q.data;
  if (!t) return q.isError ? <Screen onRefresh={() => void q.refetch()}><Empty title="تعذّر فتح التوصيلة" hint="تحقق من الإنترنت ثم اسحب للأسفل." /></Screen> : <Loading />;
  if (t.courierId === user?.id) return <Redirect href="/courier" />;
  if (t.orderId) return <Redirect href={`/orders/${t.orderId}`} />;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: DELIVERY_TYPE_LABEL[t.type] }} />
      <T variant="muted">{t.number} · {timeAgo(t.createdAt)}</T>
      <DeliveryTracker id={t.id} />
      <Card style={{ gap: 10 }}>
        {t.itemDescription && <T>{t.itemDescription}</T>}
        {t.notes && <T variant="muted">{t.notes}</T>}
        <Line label="من" value={t.pickup.text} />
        <Line label="إلى" value={t.dropoff.text} />
        {t.receipt && !t.receipt.pending && <Line label="ثمن المشتريات" value={money(t.receipt.amount)} url={t.receipt.url} />}
        <Line label="أجرة التوصيل" value={money(t.fee)} bold />
        <Line label="الدفع" value={t.payment === 'wallet' ? 'محفظة داري' : 'نقداً'} />
      </Card>
    </Screen>
  );
}

function Line({ label, value, bold, url }: { label: string; value: string; bold?: boolean; url?: string | null }) {
  const text = <T style={{ fontFamily: bold ? fonts.bold : fonts.medium, color: url ? colors.goldDeep : colors.ink, textDecorationLine: url ? 'underline' : 'none' }}>{value}</T>;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
      <T variant="muted">{label}</T>
      <View style={{ flexShrink: 1 }}>{url ? <Pressable accessibilityRole="link" accessibilityLabel={`${label}: صورة الفاتورة`} hitSlop={10} onPress={() => void Linking.openURL(url)}>{text}</Pressable> : text}</View>
    </View>
  );
}
