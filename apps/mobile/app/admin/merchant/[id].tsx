import {
  type AdminMerchantRow,
  BUSINESS_STATUS_LABEL,
  type BusinessBilling,
  type BusinessStatus,
  MERCHANT_SERVICE_INFO,
  MERCHANT_SERVICES,
  type MerchantService,
  PAYMENT_METHOD_LABEL,
  PLANS,
  SUBSCRIPTION_REQUEST_STATUS_LABEL,
  VERTICAL_META,
} from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { Chips, Gate, List, type PaymentDraft, PaymentFields, paymentBody, Row, Stepper, useCan } from '@/components/admin/kit';
import { Badge, Button, Card, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, space } from '@/theme';

const PAID_PLANS = ['starter', 'business', 'pro'] as const;
type PaidPlan = (typeof PAID_PLANS)[number];
type Kind = 'plan' | 'addon';

/** One business, everything staff can do with it — each block shown only with its permission. */
export default function MerchantAdmin() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const can = useCan();
  const qc = useQueryClient();
  const m = useApi<AdminMerchantRow>(`/admin/merchants/${id}`);
  const billing = useApi<BusinessBilling>(can('subscriptions.view') ? `/admin/businesses/${id}/billing` : null);
  const refresh = () => Promise.all([m.refetch(), billing.refetch(), qc.invalidateQueries({ queryKey: ['/admin/dashboard'] })]);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      haptic.success();
      await refresh();
      Alert.alert('تم', done);
    } catch (err) {
      Alert.alert('تعذّر', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (m.isLoading) return <Loading />;
  const b = m.data;
  if (!b) return null;

  const setStatus = (status: BusinessStatus, label: string) =>
    confirmAction(label, `«${b.name}» ستصبح ${BUSINESS_STATUS_LABEL[status]}.`, label, () => void run(() => api.request(`/admin/businesses/${id}/status`, { method: 'PATCH', body: { status } }), `أصبحت ${BUSINESS_STATUS_LABEL[status]}`));

  return (
    <Gate need="businesses.view">
      <Screen refreshing={m.isRefetching} onRefresh={() => void refresh()}>
        <Stack.Screen options={{ title: b.name }} />
        <View style={[styles.night, { gap: space(2) }]}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <T variant="small" style={{ color: colors.gold }}>{VERTICAL_META[b.vertical].labelAr}</T>
            <Badge label={BUSINESS_STATUS_LABEL[b.status]} tone={b.status === 'active' ? 'success' : b.status === 'suspended' ? 'danger' : 'gold'} />
          </View>
          <T style={{ fontFamily: 'ReemKufi_700Bold', fontSize: 26, lineHeight: 38, color: colors.ivory }}>{b.name}</T>
          <T variant="small" style={{ color: '#F6F0E0B3' }}>
            المالك: {b.owner ? `${b.owner.name ?? ''} ${b.owner.phone}`.trim() : '—'} · منذ {new Date(b.createdAt).toLocaleDateString('ar-SY')}
          </T>
          <View style={[styles.row, { flexWrap: 'wrap', marginTop: 4 }]}>
            <Badge label={`باقة ${PLANS[b.effectivePlan].nameAr}`} tone="gold" />
            {b.isVerified && <Badge label="موثّقة" tone="success" />}
            {b.isFeatured && <Badge label="مميزة" tone="gold" />}
          </View>
          <View style={[styles.row, { marginTop: 8 }]}>
            <Button small variant="onNight" title="الصفحة العامة" onPress={() => router.push(`/b/${b.slug}`)} style={{ flex: 1 }} />
            {!!(b.owner?.phone ?? b.phone) && <Button small variant="onNight" title="اتصال" onPress={() => void Linking.openURL(`tel:${b.owner?.phone ?? b.phone}`)} style={{ flex: 1 }} />}
          </View>
        </View>

        {can('businesses.review') && (
          <Section title="المراجعة">
            <View style={styles.row}>
              {b.status !== 'active' && <Button title={b.status === 'suspended' ? 'إعادة التفعيل' : 'تفعيل وتوثيق'} loading={busy} onPress={() => setStatus('active', 'تفعيل')} style={{ flex: 1 }} />}
              {b.status !== 'suspended' && <Button title={b.status === 'pending_review' ? 'رفض' : 'إيقاف'} variant="danger" loading={busy} onPress={() => setStatus('suspended', 'إيقاف')} style={{ flex: 1 }} />}
            </View>
          </Section>
        )}

        {billing.data && <BillingBlock billing={billing.data} />}
        {can('subscriptions.manage') && <Activate businessId={id} billing={billing.data} busy={busy} run={run} />}
        {can('subscriptions.manage') && billing.data && <ServiceSwitches businessId={id} billing={billing.data} busy={busy} run={run} />}
        {can('businesses.feature') && <Feature businessId={id} featured={b.isFeatured} busy={busy} run={run} />}
      </Screen>
    </Gate>
  );
}

function serviceSource(x: BusinessBilling['services'][number]): string {
  if (x.adminSwitch === false) return 'أطفأتها الإدارة';
  if (x.source === 'admin') return 'شغّلتها الإدارة';
  if (x.source === 'addon' && x.addonExpiresAt) return `خدمة إضافية حتى ${new Date(x.addonExpiresAt).toLocaleDateString('ar-SY')}`;
  if (x.source === 'plan') return 'ضمن الباقة';
  return `غير مفعّلة · ${money(MERCHANT_SERVICE_INFO[x.service].addonMonthlyPrice)} شهرياً`;
}

type SwitchMode = 'plan' | 'on' | 'off';
const SWITCH_OPTIONS = [
  { id: 'plan', label: 'حسب الباقة' },
  { id: 'on', label: 'تشغيل' },
  { id: 'off', label: 'إطفاء' },
] as const;

/** Staff override per service: force it on (no charge) or off, or let the plan and add-ons decide. */
function ServiceSwitches({ businessId, billing, busy, run }: { businessId: string; billing: BusinessBilling; busy: boolean; run: (work: () => Promise<unknown>, done: string) => Promise<void> }) {
  const [service, setService] = useState<MerchantService>(billing.services[0]!.service);
  const current = billing.services.find((x) => x.service === service)!;
  const mode: SwitchMode = current.adminSwitch === true ? 'on' : current.adminSwitch === false ? 'off' : 'plan';
  const [next, setNext] = useState<SwitchMode>(mode);
  const pick = (s: MerchantService) => {
    setService(s);
    const x = billing.services.find((y) => y.service === s)!;
    setNext(x.adminSwitch === true ? 'on' : x.adminSwitch === false ? 'off' : 'plan');
  };
  const save = () =>
    void run(
      () => api.request(`/admin/businesses/${businessId}/services/${service}`, { method: 'PUT', body: { enabled: next === 'plan' ? null : next === 'on' } }),
      next === 'plan' ? 'عادت الخدمة لتتبع الباقة' : next === 'on' ? 'شُغّلت الخدمة' : 'أُطفئت الخدمة',
    );
  return (
    <Section title="تشغيل وإطفاء الخدمات">
      <Card style={{ gap: space(3) }}>
        <T variant="small">تجاوز يدوي لكل خدمة: «تشغيل» يفتحها دون رسوم، «إطفاء» يغلقها حتى لو كانت ضمن الباقة.</T>
        <Chips options={billing.services.map((x) => ({ id: x.service, label: MERCHANT_SERVICE_INFO[x.service].nameAr }))} value={service} onChange={pick} label="الخدمة" />
        <Chips options={SWITCH_OPTIONS} value={next} onChange={setNext} label={`الحالة الآن: ${serviceSource(current)}`} />
        <Button title="حفظ" loading={busy} disabled={next === mode} onPress={save} />
      </Card>
    </Section>
  );
}

function BillingBlock({ billing }: { billing: BusinessBilling }) {
  const s = billing.subscription;
  const plan = PLANS[s.effectivePlan];
  return (
    <>
      <Section title="الباقة والاستخدام">
        <Card style={{ gap: space(2) }}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <T variant="title">{plan.nameAr}</T>
            <T variant="small">{s.expiresAt && s.effectivePlan !== 'free' ? `حتى ${new Date(s.expiresAt).toLocaleDateString('ar-SY')}` : 'بلا اشتراك مدفوع'}</T>
          </View>
          <T variant="muted">
            المنتجات {number(s.usage.products)}/{number(plan.maxProducts)} · الموظفون {number(s.usage.members)}/{number(plan.maxMembers)} · الموارد {number(s.usage.resources)}/{number(plan.maxResources)}
          </T>
        </Card>
      </Section>
      <Section title="الخدمات">
        <List>
          {billing.services.map((x, i) => (
            <Row
              key={x.service}
              first={i === 0}
              title={MERCHANT_SERVICE_INFO[x.service].nameAr}
              subtitle={serviceSource(x)}
              right={<Badge label={x.source ? 'مفعّلة' : 'مغلقة'} tone={x.source ? 'success' : 'neutral'} />}
            />
          ))}
        </List>
      </Section>
      {billing.requests.length > 0 && (
        <Section title="طلبات المنشأة" action={<Button small variant="ghost" title="كل الطلبات" onPress={() => router.push('/admin/requests')} />}>
          <List>
            {billing.requests.slice(0, 5).map((r, i) => (
              <Row
                key={r.id}
                first={i === 0}
                title={r.plan ? `باقة ${PLANS[r.plan].nameAr}` : MERCHANT_SERVICE_INFO[r.service!].nameAr}
                subtitle={`${r.months} شهر · ${new Date(r.createdAt).toLocaleDateString('ar-SY')}`}
                right={<Badge label={SUBSCRIPTION_REQUEST_STATUS_LABEL[r.status]} tone={r.status === 'pending' ? 'gold' : r.status === 'approved' ? 'success' : 'neutral'} />}
              />
            ))}
          </List>
        </Section>
      )}
      {billing.payments.length > 0 && (
        <Section title="الدفعات">
          <List>
            {billing.payments.slice(0, 10).map((p, i) => (
              <Row
                key={p.id}
                first={i === 0}
                title={`${money(p.amount)} · ${p.plan ? `باقة ${PLANS[p.plan].nameAr}` : MERCHANT_SERVICE_INFO[p.service!].nameAr}`}
                subtitle={`${p.months} شهر · ${PAYMENT_METHOD_LABEL[p.method]}${p.reference ? ` · ${p.reference}` : ''} · ${new Date(p.createdAt).toLocaleDateString('ar-SY')}`}
              />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

type Run = (work: () => Promise<unknown>, done: string) => Promise<void>;

function Activate({ businessId, billing, busy, run }: { businessId: string; billing?: BusinessBilling; busy: boolean; run: Run }) {
  const [kind, setKind] = useState<Kind>('plan');
  const [plan, setPlan] = useState<PaidPlan>('starter');
  const [service, setService] = useState<MerchantService>('featured');
  const [months, setMonths] = useState(1);
  const [draft, setDraft] = useState<PaymentDraft>({ amount: '', method: 'cash', reference: '' });
  const monthly = kind === 'plan' ? PLANS[plan].monthlyPrice : MERCHANT_SERVICE_INFO[service].addonMonthlyPrice;
  const suggested = monthly * months;
  const label = kind === 'plan' ? `باقة ${PLANS[plan].nameAr}` : MERCHANT_SERVICE_INFO[service].nameAr;
  const active = new Set(billing?.services.filter((s) => s.source === 'plan').map((s) => s.service));

  const submit = () => {
    const body = { ...paymentBody({ ...draft, amount: draft.amount || String(suggested) }), months };
    confirmAction(
      'تفعيل بعد الدفع',
      `${label} لمدة ${months} شهر مقابل ${money(body.amount)}. يُسجَّل المبلغ دخلاً في حسابات داري.`,
      'تفعيل',
      () =>
        void run(
          () => (kind === 'plan' ? api.post(`/admin/businesses/${businessId}/payments`, { ...body, plan }) : api.post(`/admin/businesses/${businessId}/addons`, { ...body, service })),
          `تم تفعيل ${label}`,
        ).then(() => setDraft({ amount: '', method: 'cash', reference: '' })),
    );
  };

  return (
    <Section title="تفعيل اشتراك أو خدمة">
      <Card style={{ gap: space(4) }}>
        <Chips options={[{ id: 'plan', label: 'باقة' }, { id: 'addon', label: 'خدمة إضافية' }] as const} value={kind} onChange={setKind} />
        {kind === 'plan' ? (
          <Chips label="الباقة" options={PAID_PLANS.map((p) => ({ id: p, label: `${PLANS[p].nameAr} · ${money(PLANS[p].monthlyPrice)}` }))} value={plan} onChange={setPlan} />
        ) : (
          <Chips
            label="الخدمة"
            options={MERCHANT_SERVICES.filter((s) => !active.has(s)).map((s) => ({ id: s, label: MERCHANT_SERVICE_INFO[s].nameAr }))}
            value={service}
            onChange={setService}
          />
        )}
        <Stepper label="المدة" value={months} onChange={setMonths} format={(n) => `${n} شهر`} />
        <PaymentFields draft={draft} onChange={setDraft} suggested={suggested} />
        <Button title={`تفعيل ${label}`} loading={busy} onPress={submit} />
      </Card>
    </Section>
  );
}

function Feature({ businessId, featured, busy, run }: { businessId: string; featured: boolean; busy: boolean; run: Run }) {
  const set = (days: number) =>
    void run(() => api.request(`/admin/businesses/${businessId}/featured`, { method: 'PATCH', body: { days } }), days ? `مميزة لمدة ${days} يوماً` : 'أُلغي التمييز');
  return (
    <Section title="ظهور مميز مجاني (هدية أو تعويض)">
      <T variant="muted">للإعلان المدفوع استخدم «خدمة إضافية ← ظهور مميز» ليُسجّل الدخل.</T>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        {[7, 30].map((d) => (
          <Button key={d} small variant="secondary" title={`${d} يوماً`} loading={busy} onPress={() => set(d)} />
        ))}
        {featured && <Button small variant="danger" title="إلغاء التمييز" loading={busy} onPress={() => set(0)} />}
      </View>
    </Section>
  );
}
