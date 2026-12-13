import { BUSINESS_ROLE_LABEL, roleAllows, type BusinessDetail, type BusinessPermission, type BusinessRole, type Vertical } from '@dari/contracts';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { ServiceTile } from '@/components/brand/service-icon';
import { ConsoleNav, type ConsoleGroup, type ConsoleItem } from '@/components/shell/console-nav';
import { Badge } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { requireUser } from '@/lib/guards';

export default async function BusinessConsoleLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/merchant/${id}`);
  const business = await apiOrNull<BusinessDetail & { role: BusinessRole | 'admin' }>(`/merchant/businesses/${id}`);
  if (!business) notFound();

  const groups = consoleGroups(id, business.vertical, business.role);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4 print:hidden">
        <ServiceTile vertical={business.vertical} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-bold text-navy">{business.name}</h1>
          <p className="text-sm text-muted">
            {business.status === 'active' ? (
              <a href={`/b/${business.slug}`} className="text-gold-deep underline" target="_blank" rel="noreferrer">صفحتك العامة ↗</a>
            ) : (
              'بانتظار التحقق قبل الظهور للعامة'
            )}
          </p>
        </div>
        <Badge tone="navy">{business.role === 'admin' ? 'إدارة داري' : BUSINESS_ROLE_LABEL[business.role]}</Badge>
      </header>
      <div className="print:hidden">
        <ConsoleNav groups={groups} />
      </div>
      {children}
    </div>
  );
}

type Page = ConsoleItem & { can?: BusinessPermission[]; only?: Vertical[] };

/**
 * The console's pages, grouped the way a shop owner thinks about the day
 * (sell → stock → money → customers → settings), and trimmed to what this
 * member's role may open and what this kind of business uses.
 */
function consoleGroups(id: string, vertical: Vertical, role: BusinessRole | 'admin'): ConsoleGroup[] {
  const base = `/merchant/${id}`;
  const groups: { label: string; pages: Page[] }[] = [
    {
      label: 'اليوم',
      pages: [
        { href: base, label: 'الطلبات', exact: true },
        { href: `${base}/dining`, label: 'الصالة والمطبخ', only: ['food'], can: ['dining.serve'] },
        { href: `${base}/kitchen`, label: 'شاشة المطبخ', only: ['food'], can: ['dining.kitchen'] },
        { href: `${base}/bookings`, label: 'الحجوزات', can: ['bookings.manage'] },
        { href: `${base}/requests`, label: 'طلبات الخدمة', only: ['services', 'health'], can: ['services.respond'] },
      ],
    },
    {
      label: 'المنتجات والمخزون',
      pages: [
        { href: `${base}/products`, label: 'المنتجات', can: ['catalog.write'] },
        { href: `${base}/stock`, label: 'المخزون', can: ['inventory.view'] },
        { href: `${base}/stock/expiry`, label: 'الصلاحية', only: ['health', 'shopping', 'food'], can: ['inventory.view'] },
        { href: `${base}/stock/scale`, label: 'الميزان', only: ['shopping'], can: ['inventory.view'] },
      ],
    },
    {
      label: 'المال',
      pages: [
        { href: `${base}/wallet`, label: 'محفظة داري', can: ['billing.view'] },
        { href: `${base}/books`, label: 'الحسابات والديون', can: ['parties.view', 'accounting.view'] },
        { href: `${base}/reports`, label: 'التقارير', can: ['analytics.view'] },
      ],
    },
    {
      label: 'الزبائن',
      pages: [
        { href: `${base}/customers`, label: 'الزبائن', can: ['customers.view'] },
        { href: `${base}/marketing`, label: 'العروض والتسويق', can: ['marketing.write'] },
      ],
    },
    {
      label: 'الإعدادات',
      pages: [
        { href: `${base}/plan`, label: 'باقتي', can: ['billing.view'] },
        { href: `${base}/team`, label: 'الفريق', can: ['members.view'] },
        { href: `${base}/plans`, label: 'مخططات المقاعد', can: ['resources.write'] },
      ],
    },
  ];
  const visible = (p: Page) =>
    (!p.only || p.only.includes(vertical)) && (role === 'admin' || !p.can || p.can.some((perm) => roleAllows(role, perm)));
  return groups
    .map((g) => ({ label: g.label, items: g.pages.filter(visible).map(({ href, label, exact }) => ({ href, label, exact })) }))
    .filter((g) => g.items.length > 0);
}
