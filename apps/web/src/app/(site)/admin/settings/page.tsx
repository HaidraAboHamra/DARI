import type { DeliveryPricing } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { requirePermission } from '@/lib/guards';
import { DeliveryPricingForm } from '../admin-forms';

export const metadata: Metadata = { title: 'إعدادات المدينة' };

export default async function AdminSettingsPage() {
  const { can } = await requirePermission('/admin/settings', 'settings.manage');
  const pricing = await api<DeliveryPricing>(`/cities/${config.city}/delivery-pricing`);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="إعدادات المدينة" subtitle="ما يُطبّق على كل الطلبات في سلمية" />
      <div className="card p-5">
        <SectionHeader title="تسعير التوصيل حسب المسافة" />
        <DeliveryPricingForm city={config.city} initial={pricing} />
      </div>
      <ul className="card divide-y divide-sand text-sm">
        {can('rides.manage') && <li className="p-4">أجور المشاوير وباقات السائقين: <Link className="font-semibold text-gold-deep" href="/admin/rides#settings">داري GO</Link></li>}
        {can('wallet.manage') && <li className="p-4">العمولات وقنوات الشحن وحدود السحب: <Link className="font-semibold text-gold-deep" href="/admin/wallet">المحافظ</Link></li>}
        {can('marketing.manage') && <li className="p-4">مكافآت الدعوات: <Link className="font-semibold text-gold-deep" href="/admin/marketing">الإعلانات والدعوات</Link></li>}
      </ul>
    </div>
  );
}
