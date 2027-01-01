import { type AuditRow, auditSummary, type DeliveryPricing } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { localPhone, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { DeliveryPricingForm } from '../admin-forms';

export const metadata: Metadata = { title: 'الأسعار والإعدادات' };

export default async function AdminSettingsPage() {
  const { can } = await requirePermission('/admin/settings', 'settings.manage');
  const [pricing, history] = await Promise.all([
    api<DeliveryPricing>(`/cities/${config.city}/delivery-pricing`),
    can('audit.view') ? api<AuditRow[]>('/admin/audit', { query: { action: 'settings.changed', limit: 15 } }) : Promise.resolve(null),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="الأسعار والإعدادات" subtitle="ما يُطبّق على كل الطلبات في سلمية، مع سجل كل تغيير" />
      <div className="card p-5">
        <SectionHeader title="تسعير التوصيل حسب المسافة" />
        <DeliveryPricingForm city={config.city} initial={pricing} />
      </div>
      <ul className="card divide-y divide-sand text-sm">
        {can('rides.manage') && <li className="p-4">أجور المشاوير وباقات السائقين: <Link className="font-semibold text-gold-deep" href="/admin/rides#settings">داري GO</Link></li>}
        {can('wallet.manage') && <li className="p-4">العمولات وقنوات الشحن وحدود السحب: <Link className="font-semibold text-gold-deep" href="/admin/wallet">المحافظ</Link></li>}
        {can('marketing.manage') && <li className="p-4">مكافآت الدعوات: <Link className="font-semibold text-gold-deep" href="/admin/marketing">الإعلانات والدعوات</Link></li>}
      </ul>
      {history && (
        <section className="card flex flex-col gap-3 p-5" aria-labelledby="history">
          <div className="flex items-center justify-between">
            <h2 id="history" className="font-bold text-navy">سجل تغيير الأسعار والإعدادات</h2>
            <Link href="/admin/audit?action=settings.changed" className="text-sm font-semibold text-gold-deep">الكل ‹</Link>
          </div>
          {history.length === 0 ? (
            <p className="text-sm text-muted">لم يتغير شيء بعد. كل حفظ يُسجَّل هنا بالقيمة السابقة والجديدة.</p>
          ) : (
            <ul className="divide-y divide-sand/60 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-x-3 py-2">
                  <span className="font-semibold">{auditSummary(h)}</span>
                  <span className="ms-auto text-muted">{h.actor ? (h.actor.name ?? localPhone(h.actor.phone)) : 'النظام'} · {timeAgo(h.createdAt)}</span>
                  <details className="w-full">
                    <summary className="cursor-pointer text-xs text-muted">قبل وبعد</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-ivory p-2 text-xs" dir="ltr">{JSON.stringify(h.changes, null, 1)}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
