import { type BusinessDetail, type BusinessSummary, MERCHANT_SERVICE_INFO, type Page, PLANS, type SubscriptionRequest, VERTICAL_META } from '@dari/contracts';
import type { Metadata } from 'next';
import { setBusinessStatus } from '@/actions/merchant';
import { AddonForm, DecideRequest } from '@/components/billing/billing-forms';
import { EmptyState, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { money, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { FeatureForm, PaymentForm } from '../admin-forms';

export const metadata: Metadata = { title: 'التجار والاشتراكات' };

/** Merchants: verification queue, plan requests, payments, add-ons and featured placement. */
export default async function AdminMerchantsPage() {
  const { can } = await requirePermission('/admin/merchants', 'businesses.view', 'subscriptions.view', 'businesses.feature');
  const when = <T,>(allowed: boolean, load: () => Promise<T>): Promise<T | null> => (allowed ? load() : Promise.resolve(null));
  const [queue, requests, directory] = await Promise.all([
    when(can('businesses.view'), () => api<BusinessDetail[]>('/admin/businesses', { query: { status: 'pending_review' } })),
    when(can('subscriptions.view'), () => api<SubscriptionRequest[]>('/admin/subscription-requests', { query: { status: 'pending' } })),
    api<Page<BusinessSummary>>('/businesses', { query: { city: config.city, limit: 50 } }),
  ]);
  const options = directory.items.map((b) => ({ id: b.id, name: b.name }));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="التجار والاشتراكات" subtitle="من ينتظر التوثيق، من طلب باقة، وتسجيل الدفعات" />

      {queue && (
        <section>
          <SectionHeader title="بانتظار التوثيق" count={queue.length} />
          {queue.length === 0 ? (
            <EmptyState title="لا منشآت بانتظار المراجعة" />
          ) : (
            <ul className="flex flex-col gap-3">
              {queue.map((b) => (
                <li key={b.id} className="card flex flex-wrap items-center gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-navy">{b.name}</p>
                    <p className="text-sm text-muted">
                      {VERTICAL_META[b.vertical].labelAr} · {b.phone ?? 'بلا هاتف'} · {timeAgo(b.createdAt)}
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
        <section id="requests">
          <SectionHeader title="طلبات الباقات والخدمات" count={requests.length} />
          {requests.length === 0 ? (
            <EmptyState title="لا طلبات بانتظار التفعيل" />
          ) : (
            <ul className="flex flex-col gap-3">
              {requests.map((r) => (
                <li key={r.id} className="card flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-bold text-navy">
                      {r.business.name} — {r.plan ? `باقة ${PLANS[r.plan].nameAr}` : MERCHANT_SERVICE_INFO[r.service!].nameAr} · {r.months} شهر
                    </p>
                    <span className="text-sm text-muted">
                      {money(r.suggestedAmount)} · {r.requestedBy.name ?? r.requestedBy.phone} · {timeAgo(r.createdAt)}
                    </span>
                  </div>
                  {r.note && <p className="text-sm">«{r.note}»</p>}
                  {can('subscriptions.manage') && <DecideRequest requestId={r.id} suggested={r.suggestedAmount} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-2">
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
        {can('businesses.feature') && (
          <div className="card p-5">
            <SectionHeader title="ظهور مميز في نتائج البحث" />
            <FeatureForm businesses={options} />
          </div>
        )}
      </section>
    </div>
  );
}
