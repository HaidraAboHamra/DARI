import { type Order, type OwnBusiness, type Page, shopNextStatuses, type SmartInsight } from '@dari/contracts';
import { dayAndClock, itemSummary, localPhone, money, ORDER_ACTION_LABEL, ORDER_STATUS_LABEL, timeAgo } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Badge, Button, Card, Chip, Empty, Loading, Screen, Section, styles, T } from '@/components/ui';
import { Bearer, type ShopBearer } from '@/components/merchant/bearer';
import { TodayCard } from '@/components/merchant/today-card';
import { api, errorMessage } from '@/lib/api';
import { call } from '@/lib/links';
import { useApi } from '@/lib/query';
import { colors, fonts, touch } from '@/theme';

const ACTIVE = new Set(['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery']);
const SEVERITY = { critical: 'danger', warning: 'gold', info: 'neutral' } as const;

/** Merchant OS on the phone: live orders with one-tap status actions + smart alerts. */
export default function MerchantHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<'live' | 'all'>('live');
  const biz = useApi<OwnBusiness>(`/merchant/businesses/${id}`);
  const orders = useApi<Page<Order>>(`/merchant/businesses/${id}/orders`, { limit: 50 }, { refetchInterval: 10_000 });
  // Only who manages the team may see it; for the others the choice is Dari or the shop.
  const team = useApi<ShopBearer[]>(`/merchant/businesses/${id}/members`, undefined, { retry: false, staleTime: 300_000 }).data ?? [];
  const smart = biz.data?.services.includes('smart_insights') ?? false;
  const insights = useApi<SmartInsight[]>(smart ? `/merchant/businesses/${id}/smart-insights` : null);
  const list = (orders.data?.items ?? []).filter((o) => tab === 'all' || ACTIVE.has(o.status));
  const pending = orders.data?.items.filter((o) => o.status === 'pending').length ?? 0;

  const move = (o: Order, status: Order['status']) =>
    api.request(`/orders/${o.id}/status`, { method: 'PATCH', body: { status } }).then(() => orders.refetch()).catch((err) => Alert.alert('تعذّر', errorMessage(err)));

  return (
    <Screen refreshing={orders.isRefetching} onRefresh={() => void Promise.all([orders.refetch(), smart && insights.refetch()])}>
      <Stack.Screen options={{ title: biz.data?.name ?? 'لوحة التاجر' }} />
      <TodayCard businessId={id} vertical={biz.data?.vertical} />
      {!!insights.data?.length && (
        <Section title="تنبيهات ذكية">
          {insights.data.map((i) => (
            <Card key={i.kind} style={{ gap: 4 }}>
              <View style={styles.row}><Badge label={i.severity === 'critical' ? 'عاجل' : i.severity === 'warning' ? 'انتباه' : 'معلومة'} tone={SEVERITY[i.severity]} /><T variant="label" style={{ flex: 1 }}>{i.title}</T></View>
              <T variant="muted">{i.detail}</T>
            </Card>
          ))}
        </Section>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label={`الجارية${pending ? ` · ${pending} جديد` : ''}`} active={tab === 'live'} onPress={() => setTab('live')} />
        <Chip label="كل الطلبات" active={tab === 'all'} onPress={() => setTab('all')} />
      </View>
      {orders.isLoading ? <Loading /> : !list.length ? <Empty title="لا طلبات جارية" hint="الطلبات الجديدة تظهر هنا تلقائياً" /> : list.map((o) => (
        <Card key={o.id} style={{ gap: 6, borderColor: o.status === 'pending' ? colors.gold : colors.sand, borderWidth: o.status === 'pending' ? 2 : 1 }}>
          <View style={styles.row}>
            <T variant="label" style={{ flex: 1 }}>{o.number} · {o.customerName ?? 'زبون'}</T>
            <Badge label={ORDER_STATUS_LABEL[o.status]} tone={o.status === 'pending' ? 'gold' : 'neutral'} />
          </View>
          {o.items.map((i, index) => (
            <T key={index} style={{ fontSize: 14 }}>
              {itemSummary(i)}
              {i.note ? <T style={{ color: colors.goldDeep, fontSize: 14 }}> — «{i.note}»</T> : null}
            </T>
          ))}
          <T variant="small">{money(o.total, o.currency)} · {o.fulfillment === 'delivery' ? `توصيل${o.address ? ` · ${o.address.text}` : ''}` : 'استلام'}{o.payment === 'wallet' ? ' · مدفوع بالمحفظة، لا تحصّل نقداً' : ' · نقداً'} · {timeAgo(o.createdAt)}</T>
          {o.notes && <T variant="small" style={{ color: colors.goldDeep }}>ملاحظة: {o.notes}</T>}
          {o.scheduledFor && <T variant="label">الموعد: {dayAndClock(o.scheduledFor)}</T>}
          {!o.customerVerified && o.customerPhone && (
            <Pressable accessibilityRole="button" onPress={() => call(o.customerPhone!)} style={{ minHeight: touch, justifyContent: 'center', backgroundColor: '#C4553D1A', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
              <T style={{ color: colors.danger }}>الرقم غير مؤكّد: اتصل قبل التحضير <T style={{ color: colors.danger, fontFamily: fonts.bold }}>{localPhone(o.customerPhone)}</T></T>
            </Pressable>
          )}
          <Bearer order={o} businessId={id} team={team} onChanged={() => void orders.refetch()} />
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {shopNextStatuses(o).map((s) => (
              <Button key={s} small title={ORDER_ACTION_LABEL[s] ?? ORDER_STATUS_LABEL[s]} variant={s === 'rejected' || s === 'cancelled' ? 'danger' : 'primary'} onPress={() => void move(o, s)} />
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
