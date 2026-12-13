import {
  type BusinessDetail,
  type BusinessSummary,
  type CityKpis,
  type DeliveryPricing,
  type DemandInsight,
  MERCHANT_SERVICE_INFO,
  type Page,
  PLANS,
  type SubscriptionRequest,
  VERTICAL_META,
  type Vertical,
} from '@dari/contracts';
import type { Metadata } from 'next';
import { setBusinessStatus } from '@/actions/merchant';
import { ButtonLink } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { Badge, EmptyState, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { money, number, percent, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { AddonForm, DecideRequest } from '@/components/billing/billing-forms';
import { DeliveryPricingForm, FeatureForm, PaymentForm, RoleForm } from './admin-forms';

export const metadata: Metadata = { title: 'ذكاء المدينة' };

interface Opportunity {
  vertical: Vertical | null;
  searches: number;
  zeroResults: number;
  activeSupply: number;
  score: number;
}

export default async function AdminPage() {
  const { can } = await requirePermission('/admin', 'dashboard.view');
  const q = { city: config.city, days: 7 };
  // Fetch only what this staff member may see; the API refuses the rest anyway.
  const when = <T,>(allowed: boolean, load: () => Promise<T>): Promise<T | null> =>
    allowed ? load() : Promise.resolve(null);
  const insights = can('insights.view');
  const [kpis, zero, top, opportunities, queue, revenue, directory, pricing, requests] =
    await Promise.all([
      when(insights, () => api<CityKpis>('/admin/insights/kpis', { query: q })),
      when(insights, () =>
        api<DemandInsight[]>('/admin/insights/demand', { query: { ...q, zeroOnly: true } }),
      ),
      when(insights, () => api<DemandInsight[]>('/admin/insights/demand', { query: q })),
      when(insights, () =>
        api<Opportunity[]>('/admin/insights/opportunities', { query: { ...q, days: 30 } }),
      ),
      when(can('businesses.view'), () =>
        api<BusinessDetail[]>('/admin/businesses', { query: { status: 'pending_review' } }),
      ),
      when(can('finance.view'), () =>
        api<{ subscriptionRevenue30d: number; payingBusinesses: number }>('/admin/revenue'),
      ),
      api<Page<BusinessSummary>>('/businesses', { query: { city: config.city, limit: 50 } }),
      when(can('settings.manage'), () =>
        api<DeliveryPricing>(`/cities/${config.city}/delivery-pricing`),
      ),
      when(can('subscriptions.view'), () =>
        api<SubscriptionRequest[]>('/admin/subscription-requests', {
          query: { status: 'pending' },
        }),
      ),
    ]);
  const options = directory.items.map((b) => ({ id: b.id, name: b.name }));
  const showTeam = can('team.manage') || can('finance.view');

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="ذكاء المدينة" subtitle="ماذا تحتاج سلمية الآن؟ آخر 7 أيام">
        {can('wallet.view') && (
          <ButtonLink href="/admin/wallet" variant="secondary">
            محافظ داري والشحن
          </ButtonLink>
        )}
        {can('rides.view') && (
          <ButtonLink href="/admin/rides" variant="secondary">
            داري GO: السائقون والمشاوير
          </ButtonLink>
        )}
        {showTeam && (
          <ButtonLink href="/admin/team" variant="night">
            فريق داري: المهام والأرباح
          </ButtonLink>
        )}
      </PageHeader>

      {(kpis || revenue) && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {kpis && (
            <>
              <Stat
                label="احتياجات مُنجزة (North Star)"
                value={number(kpis.completedNeeds7d)}
                hint="طلبات مكتملة + تقديمات وظائف + توصيلات"
              />
              <Stat label="عمليات بحث" value={number(kpis.searches7d)} />
              <Stat
                label="بحث بلا نتيجة"
                value={percent(kpis.zeroResultRate7d)}
                hint="كل بحث فاشل = فرصة عمل"
              />
              <Stat label="طلبات" value={number(kpis.orders7d)} />
              <Stat label="قيمة المعاملات GMV" value={money(kpis.gmv7d)} />
              <Stat label="أنشطة فعّالة" value={number(kpis.activeBusinesses)} />
            </>
          )}
          {revenue && (
            <>
              <Stat
                label="إيراد الاشتراكات (30 يوم)"
                value={money(revenue.subscriptionRevenue30d)}
              />
              <Stat label="أنشطة مشتركة" value={number(revenue.payingBusinesses)} />
            </>
          )}
        </section>
      )}

      {zero && top && opportunities && (
        <>
          <section className="grid gap-6 lg:grid-cols-2">
            <div>
              <SectionHeader title="طلب بلا عرض (Zero results)" />
              {zero.length === 0 ? (
                <EmptyState title="لا توجد فجوات مسجلة" />
              ) : (
                <ul className="card divide-y divide-sand/70">
                  {zero.map((d) => (
                    <li
                      key={d.normalizedQuery}
                      className="flex items-center justify-between gap-3 p-4"
                    >
                      <div>
                        <p className="font-semibold text-navy">{d.normalizedQuery}</p>
                        <p className="text-xs text-muted">
                          {d.vertical ? VERTICAL_META[d.vertical].labelAr : 'غير مصنّف'} ·{' '}
                          {timeAgo(d.lastSearchedAt)}
                        </p>
                      </div>
                      <Badge tone="danger">{number(d.zeroResults)} مرة</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <SectionHeader title="الأكثر بحثاً" />
              <ul className="card divide-y divide-sand/70">
                {top.slice(0, 12).map((d) => (
                  <li
                    key={d.normalizedQuery}
                    className="flex items-center justify-between p-4 text-sm"
                  >
                    <span className="font-medium">{d.normalizedQuery}</span>
                    <span className="tabular-nums text-muted">{number(d.searches)}</span>
                  </li>
                ))}
                {top.length === 0 && <li className="p-4 text-sm text-muted">لا بيانات بعد.</li>}
              </ul>
            </div>
          </section>

          <section>
            <SectionHeader title="محرك الفرص — طلب مرتفع وعرض منخفض (30 يوم)" />
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-ivory text-right text-muted">
                  <tr>
                    <th className="p-3">القطاع</th>
                    <th className="p-3">بحث</th>
                    <th className="p-3">بلا نتيجة</th>
                    <th className="p-3">العرض الحالي</th>
                    <th className="p-3">مؤشر الفرصة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand/70">
                  {opportunities.map((o) => (
                    <tr key={o.vertical ?? 'none'}>
                      <td className="p-3 font-semibold">
                        {o.vertical ? VERTICAL_META[o.vertical].labelAr : 'غير مصنّف'}
                      </td>
                      <td className="p-3 tabular-nums">{number(o.searches)}</td>
                      <td className="p-3 tabular-nums">{number(o.zeroResults)}</td>
                      <td className="p-3 tabular-nums">{number(o.activeSupply)}</td>
                      <td className="p-3">
                        <Badge tone={o.score >= 2 ? 'danger' : 'gold'}>{o.score}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted">
              المؤشر استرشادي — يجب التحقق ميدانياً من الطلب قبل أي قرار تجاري.
            </p>
          </section>
        </>
      )}

      {queue && (
        <section>
          <SectionHeader title="طلبات التحقق" count={queue.length} />
          {queue.length === 0 ? (
            <EmptyState title="لا توجد أنشطة بانتظار المراجعة" />
          ) : (
            <ul className="flex flex-col gap-3">
              {queue.map((b) => (
                <li key={b.id} className="card flex flex-wrap items-center gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-navy">{b.name}</p>
                    <p className="text-sm text-muted">
                      {VERTICAL_META[b.vertical].labelAr} · {b.phone ?? 'بلا هاتف'} ·{' '}
                      {timeAgo(b.createdAt)}
                    </p>
                  </div>
                  {can('businesses.review') && (
                    <>
                      <form action={setBusinessStatus.bind(null, b.id, 'active')}>
                        <SubmitButton size="sm">تفعيل وتوثيق</SubmitButton>
                      </form>
                      <form action={setBusinessStatus.bind(null, b.id, 'suspended')}>
                        <SubmitButton size="sm" variant="danger">
                          رفض
                        </SubmitButton>
                      </form>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {requests && (
        <section>
          <SectionHeader title="طلبات الاشتراك من التجار" count={requests.length} />
          {requests.length === 0 ? (
            <EmptyState title="لا طلبات بانتظار التفعيل" />
          ) : (
            <ul className="flex flex-col gap-3">
              {requests.map((r) => (
                <li key={r.id} className="card flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold text-navy">
                      {r.business.name} —{' '}
                      {r.plan
                        ? `باقة ${PLANS[r.plan].nameAr}`
                        : MERCHANT_SERVICE_INFO[r.service!].nameAr}{' '}
                      · {r.months} شهر
                    </p>
                    <span className="text-sm text-muted">
                      {money(r.suggestedAmount)} · {r.requestedBy.name ?? r.requestedBy.phone} ·{' '}
                      {timeAgo(r.createdAt)}
                    </span>
                  </div>
                  {r.note && <p className="text-sm">«{r.note}»</p>}
                  {can('subscriptions.manage') && (
                    <DecideRequest requestId={r.id} suggested={r.suggestedAmount} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className="grid gap-6 lg:grid-cols-2">
        {pricing && (
          <div className="card p-5">
            <SectionHeader title="تسعير التوصيل حسب المسافة" />
            <DeliveryPricingForm city={config.city} initial={pricing} />
          </div>
        )}
        {can('subscriptions.manage') && (
          <div className="card p-5">
            <SectionHeader title="تسجيل دفعة باقة" />
            <PaymentForm businesses={options} />
          </div>
        )}
        {can('subscriptions.manage') && (
          <div className="card p-5">
            <SectionHeader title="تفعيل خدمة إضافية" />
            <AddonForm businesses={options} />
          </div>
        )}
        <div className="flex flex-col gap-6">
          {can('businesses.feature') && (
            <div className="card p-5">
              <SectionHeader title="ظهور مميز (إعلان)" />
              <FeatureForm businesses={options} />
            </div>
          )}
          {can('users.roles') && (
            <div className="card p-5">
              <SectionHeader title="أدوار الفريق والصلاحيات" />
              <RoleForm />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
