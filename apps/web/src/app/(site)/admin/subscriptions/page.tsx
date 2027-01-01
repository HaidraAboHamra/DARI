import {
  type AuditRow,
  type BillingAnalytics,
  type BillingCatalog,
  type BusinessSummary,
  DEFAULT_BILLING_CATALOG,
  MERCHANT_SERVICE_INFO,
  type MerchantService,
  type Page,
  type PaidPlanId,
  PLANS,
  type ProductPrice,
} from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BarChart } from '@/components/admin/charts';
import { BundleActivation, CatalogEditor } from '@/components/admin/catalog-editor';
import { EmptyState, PageHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { localPhone, money, number, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'مركز الاشتراكات' };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const MONTH = new Intl.DateTimeFormat('ar-SY', { month: 'short' });

/**
 * The subscription control centre: health computed from recorded payments (MRR, churn, trial
 * conversion), the editable price catalogue with its history, and bundle activation.
 */
export default async function Subscriptions() {
  const { can } = await requirePermission('/admin/subscriptions', 'subscriptions.view');
  const [analytics, catalog, history, businesses] = await Promise.all([
    api<BillingAnalytics>('/admin/billing/analytics'),
    api<BillingCatalog>('/admin/billing/catalog'),
    can('audit.view') ? api<AuditRow[]>('/admin/audit', { query: { action: 'settings.changed', limit: 50 } }) : Promise.resolve(null),
    can('subscriptions.manage') ? api<Page<BusinessSummary>>('/businesses', { query: { city: config.city, limit: 50 } }) : Promise.resolve(null),
  ]);
  const a = analytics;
  const priceChanges = (history ?? []).filter((h) => (h.changes as { key?: string }).key === 'billing-catalog').slice(0, 10);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="مركز الاشتراكات" subtitle="صحة الاشتراكات من الدفعات المسجّلة فعلاً، والأسعار والحزم والتجارب">
        <Link href="/admin/merchants#requests" className="text-sm font-semibold text-gold-deep">
          طلبات التفعيل ({number(a.pendingRequests)}) ‹
        </Link>
      </PageHeader>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="المؤشرات">
        <Stat label="الإيراد الشهري المتكرر (MRR)" value={money(a.mrr)} hint={`سنوياً ${money(a.arr)}`} />
        <Stat label="اشتراكات مدفوعة فعّالة" value={number(a.activePaid)} hint={`${number(a.payingBusinesses)} منشأة · متوسط ${money(a.arpa)}`} />
        <Stat label="التسرّب (30 يوماً)" value={pct(a.churn30d)} hint={`${number(a.churned30d)} اشتراك لم يُجدَّد`} />
        <Stat label="تحويل التجارب" value={pct(a.trialConversion)} hint={`${number(a.activeTrials)} تجربة جارية، ${number(a.trialsEnded90d)} انتهت (90 يوماً)`} />
        <Stat label="إيراد آخر 30 يوماً" value={money(a.revenue30d)} />
        <Stat label="تنتهي خلال 7 أيام" value={number(a.expiringIn7d)} hint="فرصة تجديد: تواصل معهم" />
      </section>

      <section className="card p-5">
        <BarChart label="إيراد الاشتراكات — آخر 12 شهراً" kind="money" data={a.byMonth.map((m) => ({ label: MONTH.format(new Date(`${m.month}-01T12:00:00`)), value: m.revenue }))} />
      </section>

      <section className="card overflow-x-auto p-2" aria-labelledby="products">
        <h2 id="products" className="p-3 font-bold text-navy">
          حسب المنتج
        </h2>
        {a.byProduct.length === 0 ? (
          <EmptyState title="لا اشتراكات مدفوعة بعد" hint="تظهر هنا بعد أول دفعة تُسجَّل." />
        ) : (
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="p-2 text-start">المنتج</th>
                <th className="p-2 text-start">مدفوع فعّال</th>
                <th className="p-2 text-start">تجارب جارية</th>
                <th className="p-2 text-start">MRR</th>
                <th className="p-2 text-start">إيراد 90 يوماً</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/70">
              {a.byProduct.map((p) => (
                <tr key={p.product}>
                  <td className="p-2 font-semibold">{p.label}</td>
                  <td className="p-2 tabular-nums">{number(p.activePaid)}</td>
                  <td className="p-2 tabular-nums">{number(p.activeTrials)}</td>
                  <td className="p-2 tabular-nums">{money(p.mrr)}</td>
                  <td className="p-2 tabular-nums">{money(p.revenue90d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="catalog">
        <div>
          <h2 id="catalog" className="font-display text-2xl font-bold text-navy">
            الأسعار والحزم
          </h2>
          <p className="text-sm text-muted">
            كل منتج يُشترى وحده أو ضمن حزمة. الأسعار الجديدة تسري على الطلبات الجديدة فقط، والتاجر الذي دفع يحتفظ بما دفع له حتى نهاية مدته.
          </p>
        </div>
        <CatalogEditor initial={catalog} canEdit={can('subscriptions.manage')} />
      </section>

      {businesses && catalog.bundles.length > 0 && (
        <section className="card flex flex-col gap-3 p-5" aria-labelledby="bundle-activate">
          <h2 id="bundle-activate" className="font-bold text-navy">
            تفعيل حزمة لمنشأة بعد استلام الدفعة
          </h2>
          <BundleActivation businesses={businesses.items.map((b) => ({ id: b.id, name: b.name }))} bundles={catalog.bundles} />
        </section>
      )}

      {history && (
        <section className="card flex flex-col gap-3 p-5" aria-labelledby="price-history">
          <h2 id="price-history" className="font-bold text-navy">
            سجل تغيير الأسعار
          </h2>
          {priceChanges.length === 0 ? (
            <p className="text-sm text-muted">لم تتغير الأسعار بعد — تعمل الأسعار الافتراضية.</p>
          ) : (
            <ul className="divide-y divide-sand/60 text-sm">
              {priceChanges.map((h) => {
                const c = h.changes as { before: BillingCatalog | null; after: BillingCatalog };
                const diffs = catalogDiff(c.before, c.after);
                return (
                  <li key={h.id} className="flex flex-col gap-1 py-2">
                    <span className="text-muted">
                      {h.actor ? (h.actor.name ?? localPhone(h.actor.phone)) : 'النظام'} · {timeAgo(h.createdAt)}
                    </span>
                    {diffs.length === 0 ? <span>حفظ دون تغيير في الأسعار</span> : diffs.map((d) => <span key={d}>{d}</span>)}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/** «نقطة البيع: السعر 75,000 ← 80,000» lines between two saved catalogues. */
function catalogDiff(saved: BillingCatalog | null, after: BillingCatalog): string[] {
  // The first save is compared with the default prices it replaced.
  const before = saved ?? DEFAULT_BILLING_CATALOG;
  const out: string[] = [];
  const fields: [keyof ProductPrice, string][] = [
    ['monthlyPrice', 'السعر'],
    ['quarterlyDiscount', 'خصم 3 أشهر'],
    ['annualDiscount', 'الخصم السنوي'],
    ['trialDays', 'أيام التجربة'],
    ['active', 'معروض'],
  ];
  const show = (v: unknown, k: keyof ProductPrice) => (typeof v === 'boolean' ? (v ? 'نعم' : 'لا') : typeof v !== 'number' ? '—' : k === 'monthlyPrice' ? money(v) : number(v));
  const compare = (label: string, b: ProductPrice | undefined, a: ProductPrice | undefined) => {
    if (!a) return out.push(`${label}: حُذفت`);
    if (!b) return out.push(`${label}: أُضيفت بسعر ${money(a.monthlyPrice)}`);
    for (const [k, name] of fields) if (b[k] !== a[k]) out.push(`${label}: ${name} ${show(b[k], k)} ← ${show(a[k], k)}`);
  };
  for (const p of Object.keys(after.plans) as PaidPlanId[]) compare(`باقة ${PLANS[p].nameAr}`, before?.plans?.[p], after.plans[p]);
  for (const s of Object.keys(after.services) as MerchantService[]) compare(MERCHANT_SERVICE_INFO[s]?.nameAr ?? s, before?.services?.[s], after.services[s]);
  const ids = new Set([...(before?.bundles ?? []).map((b) => b.id), ...after.bundles.map((b) => b.id)]);
  for (const id of ids) {
    const b = before?.bundles?.find((x) => x.id === id);
    const a = after.bundles.find((x) => x.id === id);
    compare(`حزمة ${a?.nameAr ?? b?.nameAr ?? id}`, b, a);
    if (a && b && a.services.join() !== b.services.join()) out.push(`حزمة ${a.nameAr}: تغيّرت خدماتها`);
  }
  return out.slice(0, 12);
}
