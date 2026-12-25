import {
  billingItemLabel,
  type BillingRecommendation,
  type BusinessBilling,
  type BusinessRole,
  ENTITLED_STATES,
  ENTITLEMENT_STATE_LABEL,
  type EntitlementState,
  MERCHANT_SERVICE_INFO,
  type MerchantService,
  PAID_PLAN_IDS,
  PAYMENT_METHOD_LABEL,
  PLAN_SERVICES,
  PLANS,
  SUBSCRIPTION_REQUEST_STATUS_LABEL,
} from '@dari/contracts';
import type { Metadata } from 'next';
import { cancelSubscriptionRequest } from '@/actions/billing';
import { RequestForm, TrialButton } from '@/components/billing/billing-forms';
import { ActionButton } from '@/components/team/team-forms';
import { Badge, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { money, number } from '@/lib/format';

export const metadata: Metadata = { title: 'باقتي والخدمات' };

const date = (iso: string) => new Date(iso).toLocaleDateString('ar-SY');

const STATE_TONE: Record<EntitlementState, 'success' | 'gold' | 'danger' | 'neutral' | 'navy'> = {
  included: 'success',
  bundle: 'success',
  active: 'success',
  trial: 'gold',
  granted: 'navy',
  suspended: 'danger',
  pending_payment: 'gold',
  expired: 'neutral',
  available: 'neutral',
};

/**
 * «باقتي والخدمات» — the merchant marketplace: what is active and until when, suggestions worked
 * out from the business's own numbers, plans, bundles, each service on its own (with a free trial
 * where Dari offers one), and the payment history. Prices come from Dari's catalogue.
 */
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [billing, business] = await Promise.all([
    apiOrNull<BusinessBilling>(`/merchant/businesses/${id}/billing`),
    apiOrNull<{ role: BusinessRole | 'admin' }>(`/merchant/businesses/${id}`),
  ]);
  if (!billing) return <EmptyState title="هذه الصفحة للمالك والمدير والمحاسب" />;
  const owner = business?.role === 'owner' || business?.role === 'admin';
  const { subscription: s, services, requests, payments, catalog, bundles: mine, recommendations } = billing;
  const plan = PLANS[s.effectivePlan];
  const pending = requests.filter((r) => r.status === 'pending');
  const pendingKey = new Set(pending.map((r) => r.plan ?? r.service ?? r.bundleId));
  const active = services.filter((x) => ENTITLED_STATES.includes(x.state));
  const label = (x: { plan?: BusinessBilling['payments'][number]['plan']; service?: MerchantService | null; bundleId?: string | null }) =>
    billingItemLabel(x, catalog.bundles);

  return (
    <div className="flex flex-col gap-8">
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat label="باقتك" value={plan.nameAr} hint={s.expiresAt && s.effectivePlan !== 'free' ? `حتى ${date(s.expiresAt)}` : 'مجانية دائماً'} />
        <Stat label="المنتجات" value={`${number(s.usage.products)} / ${number(plan.maxProducts)}`} />
        <Stat label="الموظفون" value={`${number(s.usage.members)} / ${number(plan.maxMembers)}`} />
        <Stat label="خدمات مفعّلة" value={number(active.length)} hint={`من ${number(services.length)}`} />
      </section>

      {recommendations.length > 0 && owner && (
        <section aria-labelledby="recs">
          <SectionHeader title="مقترح لنشاطك" />
          <ul id="recs" className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {recommendations.map((r) => (
              <Recommendation key={`${r.kind}:${r.id}`} r={r} businessId={id} billing={billing} disabled={pendingKey.has(r.id)} />
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section>
          <SectionHeader title="طلباتك قيد التفعيل" />
          <ul className="flex flex-col gap-2">
            {pending.map((r) => (
              <li key={r.id} className="card flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-navy">{label(r)}</p>
                  <p className="text-sm text-muted">
                    {r.months} شهر · {money(r.suggestedAmount)} · بانتظار استلام الدفعة من فريق داري
                  </p>
                </div>
                {owner && (
                  <ActionButton action={cancelSubscriptionRequest.bind(null, id, r.id)} confirm="إلغاء هذا الطلب؟" variant="ghost">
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
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {PAID_PLAN_IDS.map((p) => {
            const info = PLANS[p];
            const price = catalog.plans[p];
            const current = s.effectivePlan === p;
            if (!price.active && !current) return null;
            return (
              <div key={p} className={`card flex flex-col gap-3 p-5 ${current ? 'ring-2 ring-gold' : ''}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display text-2xl font-bold text-navy">{info.nameAr}</h3>
                  {current && <Badge tone="gold">باقتك</Badge>}
                </div>
                <p className="text-xl font-bold text-navy">
                  {money(price.monthlyPrice)}
                  <span className="text-sm font-normal text-muted"> / شهر</span>
                </p>
                {price.annualDiscount > 0 && <p className="text-xs font-semibold text-gold-deep">وفّر {price.annualDiscount}% بالدفع السنوي</p>}
                <p className="text-sm text-muted">
                  حتى {number(info.maxProducts)} منتج · {number(info.maxMembers)} موظفين · {number(info.maxResources)} موارد حجز
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {PLAN_SERVICES[p].map((x) => (
                    <li key={x}>✓ {MERCHANT_SERVICE_INFO[x].nameAr}</li>
                  ))}
                </ul>
                {owner && price.active && (
                  <div className="mt-auto">
                    <RequestForm businessId={id} item={{ kind: 'plan', plan: p }} price={price} label={current ? 'جدّد' : `اطلب ${info.nameAr}`} disabled={pendingKey.has(p)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {(catalog.bundles.some((b) => b.active) || mine.length > 0) && (
        <section>
          <SectionHeader title="الحزم — خدمات معاً بسعر أقل" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {catalog.bundles.map((b) => {
              const owned = mine.find((x) => x.bundleId === b.id && x.active);
              if (!b.active && !owned) return null;
              const separately = b.services.reduce((sum, x) => sum + catalog.services[x].monthlyPrice, 0);
              return (
                <div key={b.id} className={`card flex flex-col gap-3 p-5 ${owned ? 'ring-2 ring-gold' : ''}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-lg font-bold text-navy">{b.nameAr}</h3>
                    {owned && <Badge tone="gold">حتى {date(owned.expiresAt)}</Badge>}
                  </div>
                  <p className="text-sm text-muted">{b.description}</p>
                  <p className="text-xl font-bold text-navy">
                    {money(b.monthlyPrice)}
                    <span className="text-sm font-normal text-muted"> / شهر</span>
                  </p>
                  {separately > b.monthlyPrice && <p className="text-xs font-semibold text-success">وفّر {money(separately - b.monthlyPrice)} شهرياً عن شرائها منفصلة</p>}
                  <ul className="flex flex-col gap-1 text-sm">
                    {(owned?.services ?? b.services).map((x) => (
                      <li key={x}>✓ {MERCHANT_SERVICE_INFO[x].nameAr}</li>
                    ))}
                  </ul>
                  {owner && b.active && (
                    <div className="mt-auto">
                      <RequestForm businessId={id} item={{ kind: 'bundle', bundleId: b.id }} price={b} label={owned ? 'جدّد' : 'اطلب الحزمة'} disabled={pendingKey.has(b.id)} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionHeader title="الخدمات — خذ ما تحتاجه فقط" />
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {services.map((x) => {
            const info = MERCHANT_SERVICE_INFO[x.service];
            const price = catalog.services[x.service];
            const entitled = ENTITLED_STATES.includes(x.state);
            const buyable = owner && price.active && x.state !== 'included' && x.state !== 'bundle' && x.state !== 'suspended';
            const trial = owner && price.active && price.trialDays > 0 && !x.trialUsed && x.service !== 'featured' && (x.state === 'available' || x.state === 'expired');
            return (
              <li key={x.service} className="card flex flex-col gap-2 p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-navy">{info.nameAr}</p>
                  {x.state === 'available' ? (
                    <span className="font-bold text-navy">{money(price.monthlyPrice)}/شهر</span>
                  ) : (
                    <Badge tone={STATE_TONE[x.state]}>
                      {ENTITLEMENT_STATE_LABEL[x.state]}
                      {entitled && x.expiresAt && x.state !== 'included' ? ` حتى ${date(x.expiresAt)}` : ''}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted">{info.description}</p>
                {x.state === 'suspended' && <p className="text-sm text-danger">أوقفتها إدارة داري لنشاطك — تواصل مع الدعم.</p>}
                {trial && <TrialButton businessId={id} service={x.service} days={price.trialDays} />}
                {buyable && x.state !== 'pending_payment' && (
                  <RequestForm businessId={id} item={{ kind: 'addon', service: x.service }} price={price} label={entitled ? 'جدّد' : 'اشترك'} disabled={pendingKey.has(x.service)} />
                )}
              </li>
            );
          })}
        </ul>
        {!owner && <p className="mt-2 text-sm text-muted">طلب الباقات والخدمات من صلاحية مالك المنشأة.</p>}
      </section>

      {payments.length > 0 && (
        <section>
          <SectionHeader title="دفعاتك" />
          <ul className="card divide-y divide-sand/70">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <span className="font-semibold">
                  {label(p)} · {p.months} شهر
                </span>
                <span className="text-muted">
                  {p.amount > 0 ? money(p.amount) : 'مجاناً'} · {PAYMENT_METHOD_LABEL[p.method]} · {date(p.createdAt)} · حتى {date(p.periodEnd)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {requests.some((r) => r.status !== 'pending') && (
        <section>
          <SectionHeader title="طلبات سابقة" />
          <ul className="card divide-y divide-sand/70">
            {requests
              .filter((r) => r.status !== 'pending')
              .slice(0, 8)
              .map((r) => (
                <li key={r.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                  <span>
                    {label(r)}
                    {r.decisionNote ? ` — ${r.decisionNote}` : ''}
                  </span>
                  <Badge tone={r.status === 'approved' ? 'success' : 'neutral'}>{SUBSCRIPTION_REQUEST_STATUS_LABEL[r.status]}</Badge>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Recommendation({ r, businessId, billing, disabled }: { r: BillingRecommendation; businessId: string; billing: BusinessBilling; disabled: boolean }) {
  const { catalog, services } = billing;
  const service = r.kind === 'service' ? (r.id as MerchantService) : null;
  const status = service ? services.find((x) => x.service === service) : null;
  const card = r.kind === 'plan' ? catalog.plans[r.id as (typeof PAID_PLAN_IDS)[number]] : r.kind === 'bundle' ? catalog.bundles.find((b) => b.id === r.id) : catalog.services[service!];
  if (!card) return null;
  const trial = service && card.trialDays > 0 && status && !status.trialUsed && service !== 'featured';
  return (
    <li className="card flex flex-col gap-2 border-s-4 border-gold p-5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-bold text-navy">{r.title}</p>
        <span className="text-sm font-bold text-navy">{money(r.monthlyPrice)}/شهر</span>
      </div>
      <p className="text-sm text-muted">{r.reason}</p>
      {r.saving > 0 && <p className="text-xs font-semibold text-success">توفير {money(r.saving)} شهرياً</p>}
      {trial ? (
        <TrialButton businessId={businessId} service={service} days={card.trialDays} />
      ) : (
        <RequestForm
          businessId={businessId}
          item={r.kind === 'plan' ? { kind: 'plan', plan: r.id as (typeof PAID_PLAN_IDS)[number] } : r.kind === 'bundle' ? { kind: 'bundle', bundleId: r.id } : { kind: 'addon', service: service! }}
          price={card}
          label="اطلب"
          disabled={disabled}
        />
      )}
    </li>
  );
}
