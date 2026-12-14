import {
  billingItemLabel,
  ENTITLED_STATES,
  ENTITLEMENT_STATE_LABEL,
  priceFor,
  type BusinessBilling,
  type BusinessRole,
  MERCHANT_SERVICE_INFO,
  type MerchantService,
  PAYMENT_METHOD_LABEL,
  PLAN_SERVICES,
  PLANS,
  SUBSCRIPTION_REQUEST_STATUS_LABEL,
} from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { List, Row, Stepper } from '@/components/admin/kit';
import { Badge, Button, Card, Empty, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts, space } from '@/theme';

const PAID = ['starter', 'business', 'pro'] as const;
type Paid = (typeof PAID)[number];

/** «باقتي والخدمات»: what the business has, what more it can get, and a one-tap request to Dari. */
export default function MyPlan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const biz = useApi<{ name: string; role: BusinessRole | 'admin' }>(`/merchant/businesses/${id}`);
  const q = useApi<BusinessBilling>(`/merchant/businesses/${id}/billing`);
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);
  const owner = biz.data?.role === 'owner' || biz.data?.role === 'admin';

  if (q.isLoading) return <Loading />;
  if (!q.data) return <Empty title="هذه الصفحة للمالك والمدير والمحاسب" />;
  const { subscription: s, services, requests, payments, catalog } = q.data;
  const plan = PLANS[s.effectivePlan];
  const pending = requests.filter((r) => r.status === 'pending');
  const pendingKey = new Set(pending.map((r) => r.plan ?? r.service ?? r.bundleId));

  const ask = (body: object, key: string, label: string, price: number) =>
    confirmAction('طلب تفعيل', `${label} لمدة ${months} شهر بسعر ${money(price)}. سيتواصل معك فريق داري لاستلام الدفعة ثم يُفعّل فوراً.`, 'أرسل الطلب', async () => {
      setBusy(key);
      try {
        await api.post(`/merchant/businesses/${id}/billing/requests`, { ...body, months });
        haptic.success();
        await q.refetch();
        Alert.alert('وصل طلبك', 'سيتواصل معك فريق داري قريباً.');
      } catch (err) {
        Alert.alert('تعذّر', errorMessage(err));
      } finally {
        setBusy(null);
      }
    });
  const cancel = (requestId: string) =>
    confirmAction('إلغاء الطلب', 'هل تريد إلغاء هذا الطلب؟', 'إلغاء الطلب', () =>
      void api.request(`/merchant/businesses/${id}/billing/requests/${requestId}`, { method: 'DELETE' }).then(() => q.refetch()).catch((err) => Alert.alert('تعذّر', errorMessage(err))),
    );

  const usage = [
    { label: 'المنتجات', used: s.usage.products, max: plan.maxProducts },
    { label: 'الموظفون', used: s.usage.members, max: plan.maxMembers },
    { label: 'الموارد القابلة للحجز', used: s.usage.resources, max: plan.maxResources },
  ];

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: 'باقتي والخدمات' }} />
      <View style={[styles.night, { gap: space(3) }]}>
        <T variant="small" style={{ color: colors.gold }}>{biz.data?.name}</T>
        <T style={{ fontFamily: fonts.display, fontSize: 28, lineHeight: 40, color: colors.ivory }}>باقة {plan.nameAr}</T>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>{s.expiresAt && s.effectivePlan !== 'free' ? `سارية حتى ${new Date(s.expiresAt).toLocaleDateString('ar-SY')}` : 'مجانية دائماً — رقِّ عندما تحتاج أكثر'}</T>
        {usage.map((u) => (
          <View key={u.label} style={{ gap: 4 }}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <T variant="small" style={{ color: colors.ivory }}>{u.label}</T>
              <T variant="small" style={{ color: u.used >= u.max ? colors.champagne : '#F6F0E0B3' }}>{number(u.used)} / {number(u.max)}</T>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EBD59633' }}>
              <View style={{ height: 6, borderRadius: 3, width: `${Math.min(100, (u.used / Math.max(1, u.max)) * 100)}%`, backgroundColor: u.used >= u.max ? colors.danger : colors.gold }} />
            </View>
          </View>
        ))}
      </View>

      {pending.length > 0 && (
        <Section title="طلباتك قيد التفعيل">
          {pending.map((r) => (
            <Card key={r.id} style={[styles.row, { gap: 12 }] as never}>
              <View style={{ flex: 1 }}>
                <T variant="label">{billingItemLabel(r)}</T>
                <T variant="small">{r.months} شهر · {money(r.suggestedAmount)} · بانتظار استلام الدفعة</T>
              </View>
              {owner && <Button small variant="ghost" title="إلغاء" onPress={() => cancel(r.id)} />}
            </Card>
          ))}
        </Section>
      )}

      {owner && <Stepper label="مدة الاشتراك" value={months} onChange={setMonths} max={12} format={(n) => `${n} شهر`} />}

      <Section title="الباقات">
        {PAID.map((p: Paid) => {
          const info = PLANS[p];
          const current = s.effectivePlan === p;
          return (
            <Card key={p} style={{ gap: space(2), borderColor: current ? colors.gold : colors.sand, borderWidth: current ? 2 : 1 }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <T variant="title">{info.nameAr}</T>
                <T style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.navy }}>{money(catalog.plans[p].monthlyPrice)}<T variant="small"> / شهر</T></T>
              </View>
              <T variant="muted">حتى {number(info.maxProducts)} منتج · {number(info.maxMembers)} موظفين · {number(info.maxResources)} موارد حجز</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {PLAN_SERVICES[p].map((x) => (
                  <Badge key={x} label={MERCHANT_SERVICE_INFO[x].nameAr} tone="neutral" />
                ))}
              </View>
              {owner && (
                <Button
                  small
                  variant={current ? 'secondary' : 'primary'}
                  title={pendingKey.has(p) ? 'بانتظار التفعيل' : current ? `جدّد ${months} شهر` : `اطلب ${info.nameAr}`}
                  disabled={pendingKey.has(p)}
                  loading={busy === p}
                  onPress={() => ask({ kind: 'plan', plan: p }, p, `باقة ${info.nameAr}`, priceFor(catalog.plans[p], months))}
                />
              )}
            </Card>
          );
        })}
      </Section>

      <Section title="خدمات إضافية بالشهر">
        <T variant="muted">خذ الخدمة التي تحتاجها فقط دون ترقية الباقة.</T>
        {services.map((x) => {
          const info = MERCHANT_SERVICE_INFO[x.service as MerchantService];
          return (
            <Card key={x.service} style={{ gap: 6 }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <T variant="label" style={{ flex: 1 }}>{info.nameAr}</T>
                {x.state !== 'available' ? <Badge label={ENTITLEMENT_STATE_LABEL[x.state]} tone={ENTITLED_STATES.includes(x.state) ? 'success' : 'neutral'} /> : <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{money(catalog.services[x.service].monthlyPrice)}</T>}
              </View>
              <T variant="muted">{info.description}</T>
              {x.expiresAt && x.state !== 'included' && x.state !== 'available' && <T variant="small">حتى {new Date(x.expiresAt).toLocaleDateString('ar-SY')}</T>}
              {owner && catalog.services[x.service].active && !['included', 'bundle', 'suspended', 'pending_payment'].includes(x.state) && (
                <Button
                  small
                  variant="secondary"
                  title={pendingKey.has(x.service) ? 'بانتظار التفعيل' : x.source === 'addon' ? `جدّد ${months} شهر` : `اطلبها · ${months} شهر`}
                  disabled={pendingKey.has(x.service)}
                  loading={busy === x.service}
                  onPress={() => ask({ kind: 'addon', service: x.service }, x.service, info.nameAr, priceFor(catalog.services[x.service], months))}
                />
              )}
            </Card>
          );
        })}
        {!owner && <T variant="small">طلب الباقات والخدمات من صلاحية مالك المنشأة.</T>}
      </Section>

      {payments.length > 0 && (
        <Section title="دفعاتك">
          <List>
            {payments.map((p, i) => (
              <Row key={p.id} first={i === 0} title={`${money(p.amount)} · ${billingItemLabel(p)}`} subtitle={`${p.months} شهر · ${PAYMENT_METHOD_LABEL[p.method]} · ${new Date(p.createdAt).toLocaleDateString('ar-SY')}`} />
            ))}
          </List>
        </Section>
      )}
      {requests.some((r) => r.status === 'declined') && (
        <Section title="طلبات سابقة">
          <List>
            {requests.filter((r) => r.status !== 'pending').slice(0, 5).map((r, i) => (
              <Row key={r.id} first={i === 0} title={billingItemLabel(r)} subtitle={r.decisionNote ?? undefined} right={<Badge label={SUBSCRIPTION_REQUEST_STATUS_LABEL[r.status]} tone={r.status === 'approved' ? 'success' : 'neutral'} />} />
            ))}
          </List>
        </Section>
      )}
    </Screen>
  );
}
