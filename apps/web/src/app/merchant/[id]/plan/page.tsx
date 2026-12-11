import {
  type BusinessBilling,
  type BusinessRole,
  MERCHANT_SERVICE_INFO,
  PAYMENT_METHOD_LABEL,
  PLAN_SERVICES,
  PLANS,
  SUBSCRIPTION_REQUEST_STATUS_LABEL,
} from '@dari/contracts';
import type { Metadata } from 'next';
import { cancelSubscriptionRequest } from '@/actions/billing';
import { RequestForm } from '@/components/billing/billing-forms';
import { ActionButton } from '@/components/team/team-forms';
import { Badge, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { money, number } from '@/lib/format';

export const metadata: Metadata = { title: 'باقتي والخدمات' };

const PAID = ['starter', 'business', 'pro'] as const;
const date = (iso: string) => new Date(iso).toLocaleDateString('ar-SY');

/** «باقتي والخدمات»: current plan and usage, plans and add-ons to request, pending requests and payments. */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [billing, business] = await Promise.all([
    apiOrNull<BusinessBilling>(`/merchant/businesses/${id}/billing`),
    apiOrNull<{ role: BusinessRole | 'admin' }>(`/merchant/businesses/${id}`),
  ]);
  if (!billing) return <EmptyState title="هذه الصفحة للمالك والمدير والمحاسب" />;
  const owner = business?.role === 'owner' || business?.role === 'admin';
  const { subscription: s, services, requests, payments } = billing;
  const plan = PLANS[s.effectivePlan];
  const pending = requests.filter((r) => r.status === 'pending');
  const pendingKey = new Set(pending.map((r) => r.plan ?? r.service));

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-3 sm:grid-cols-4">
        <Stat
          label="باقتك"
          value={plan.nameAr}
          hint={
            s.expiresAt && s.effectivePlan !== 'free' ? `حتى ${date(s.expiresAt)}` : 'مجانية دائماً'
          }
        />
        <Stat
          label="المنتجات"
          value={`${number(s.usage.products)} / ${number(plan.maxProducts)}`}
        />
        <Stat label="الموظفون" value={`${number(s.usage.members)} / ${number(plan.maxMembers)}`} />
        <Stat
          label="موارد الحجز"
          value={`${number(s.usage.resources)} / ${number(plan.maxResources)}`}
        />
      </section>

      {pending.length > 0 && (
        <section>
          <SectionHeader title="طلباتك قيد التفعيل" />
          <ul className="flex flex-col gap-2">
            {pending.map((r) => (
              <li key={r.id} className="card flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-navy">
                    {r.plan
                      ? `باقة ${PLANS[r.plan].nameAr}`
                      : MERCHANT_SERVICE_INFO[r.service!].nameAr}
                  </p>
                  <p className="text-sm text-muted">
                    {r.months} شهر · {money(r.suggestedAmount)} · بانتظار استلام الدفعة من فريق داري
                  </p>
                </div>
                {owner && (
                  <ActionButton
                    action={cancelSubscriptionRequest.bind(null, id, r.id)}
                    confirm="إلغاء هذا الطلب؟"
                    variant="ghost"
                  >
                    إلغاء
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionHeader title="الباقات" />
        <div className="grid gap-4 lg:grid-cols-3">
          {PAID.map((p) => {
            const info = PLANS[p];
            const current = s.effectivePlan === p;
            return (
              <div
                key={p}
                className={`card flex flex-col gap-3 p-5 ${current ? 'ring-2 ring-gold' : ''}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-2xl font-bold text-navy">{info.nameAr}</h3>
                  {current && <Badge tone="gold">باقتك</Badge>}
                </div>
                <p className="text-xl font-bold text-navy">
                  {money(info.monthlyPrice)}
                  <span className="text-sm font-normal text-muted"> / شهر</span>
                </p>
                <p className="text-sm text-muted">
                  حتى {number(info.maxProducts)} منتج · {number(info.maxMembers)} موظفين ·{' '}
                  {number(info.maxResources)} موارد حجز
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {PLAN_SERVICES[p].map((x) => (
                    <li key={x}>✓ {MERCHANT_SERVICE_INFO[x].nameAr}</li>
                  ))}
                </ul>
                {owner && (
                  <div className="mt-auto">
                    <RequestForm
                      businessId={id}
                      item={{ kind: 'plan', plan: p }}
                      label={current ? 'جدّد' : `اطلب ${info.nameAr}`}
                      disabled={pendingKey.has(p)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionHeader title="خدمات إضافية بالشهر — خذ ما تحتاجه فقط" />
        <ul className="grid gap-3 lg:grid-cols-2">
          {services.map((x) => {
            const info = MERCHANT_SERVICE_INFO[x.service];
            return (
              <li key={x.service} className="card flex flex-col gap-2 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-navy">{info.nameAr}</p>
                  {x.source ? (
                    <Badge tone="success">
                      {x.source === 'plan' ? 'ضمن باقتك' : `مفعّلة حتى ${date(x.addonExpiresAt!)}`}
                    </Badge>
                  ) : (
                    <span className="font-bold text-navy">{money(info.addonMonthlyPrice)}/شهر</span>
                  )}
                </div>
                <p className="text-sm text-muted">{info.description}</p>
                {owner && x.source !== 'plan' && (
                  <RequestForm
                    businessId={id}
                    item={{ kind: 'addon', service: x.service }}
                    label={x.source ? 'جدّد' : 'اطلبها'}
                    disabled={pendingKey.has(x.service)}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {!owner && (
          <p className="mt-2 text-sm text-muted">طلب الباقات والخدمات من صلاحية مالك المنشأة.</p>
        )}
      </section>

      {payments.length > 0 && (
        <section>
          <SectionHeader title="دفعاتك" />
          <ul className="card divide-y divide-sand/70">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <span className="font-semibold">
                  {p.plan
                    ? `باقة ${PLANS[p.plan].nameAr}`
                    : MERCHANT_SERVICE_INFO[p.service!].nameAr}{' '}
                  · {p.months} شهر
                </span>
                <span className="text-muted">
                  {money(p.amount)} · {PAYMENT_METHOD_LABEL[p.method]} · {date(p.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {requests.some((r) => r.status === 'declined') && (
        <section>
          <SectionHeader title="طلبات سابقة" />
          <ul className="card divide-y divide-sand/70">
            {requests
              .filter((r) => r.status !== 'pending')
              .slice(0, 8)
              .map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                  <span>
                    {r.plan
                      ? `باقة ${PLANS[r.plan].nameAr}`
                      : MERCHANT_SERVICE_INFO[r.service!].nameAr}
                    {r.decisionNote ? ` — ${r.decisionNote}` : ''}
                  </span>
                  <Badge tone={r.status === 'approved' ? 'success' : 'neutral'}>
                    {SUBSCRIPTION_REQUEST_STATUS_LABEL[r.status]}
                  </Badge>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
