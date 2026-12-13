import { type AdminDashboard, PLATFORM_ROLE_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { adminAreasFor } from '@/lib/admin-areas';
import { money, number } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'لوحة الإدارة' };

interface Task {
  label: string;
  count: number;
  href: string;
  urgent?: boolean;
}

/**
 * The admin home: what waits for me, a few numbers, and a door to every area I may open.
 * The details live in each area's own page, so this stays short.
 */
export default async function AdminHome() {
  const { can } = await requirePermission('/admin', 'dashboard.view');
  const d = await api<AdminDashboard>('/admin/dashboard');
  const tasks: Task[] = [
    { label: 'بلاغ طوارئ في مشوار', count: d.inbox.sos ?? 0, href: '/admin/rides', urgent: true },
    { label: 'منشأة بانتظار التوثيق', count: d.merchants?.pendingReview ?? 0, href: '/admin/merchants' },
    { label: 'طلب اشتراك من تاجر', count: d.subscriptions?.pendingRequests ?? 0, href: '/admin/merchants#requests' },
    { label: 'طلب شحن محفظة', count: d.inbox.topups ?? 0, href: '/admin/wallet' },
    { label: 'طلب سحب أرباح', count: d.inbox.withdrawals ?? 0, href: '/admin/wallet#withdrawals' },
    { label: 'سائق بانتظار الاعتماد', count: d.inbox.drivers ?? 0, href: '/admin/rides' },
    { label: 'باقة تنتهي خلال أسبوع', count: d.subscriptions?.expiringSoon ?? 0, href: '/admin/merchants' },
  ].filter((t) => t.count > 0);
  const groups = adminAreasFor(can);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="لوحة الإدارة" subtitle={`صلاحياتك: ${PLATFORM_ROLE_LABEL[d.role]}`} />

      <section aria-labelledby="inbox">
        <h2 id="inbox" className="mb-3 font-display text-lg font-bold text-navy">
          يحتاج انتباهك
        </h2>
        {tasks.length === 0 ? (
          <p className="card p-5 text-center text-muted">لا شيء معلّق الآن. 👌</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tasks.map((t) => (
              <li key={t.label}>
                <Link
                  href={t.href}
                  className={`flex items-center gap-4 rounded-2xl p-4 transition hover:-translate-y-0.5 ${t.urgent ? 'bg-danger text-white' : 'card hover:ring-gold'}`}
                >
                  <span className={`font-display text-3xl font-bold tabular-nums ${t.urgent ? '' : 'text-gold-deep'}`}>{number(t.count)}</span>
                  <span className="font-semibold">{t.label}</span>
                  <span aria-hidden className="ms-auto opacity-60">
                    ‹
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {d.orders && <Stat label="طلبات اليوم" value={number(d.orders.today)} hint={`${number(d.orders.week)} هذا الأسبوع`} />}
        {d.orders && <Stat label="قيمة الطلبات (7 أيام)" value={money(d.orders.gmv7d)} />}
        {d.inbox.liveRides !== null && <Stat label="مشاوير جارية الآن" value={number(d.inbox.liveRides)} />}
        {d.merchants && <Stat label="منشآت فعّالة" value={number(d.merchants.active)} hint={`${number(d.merchants.paying)} مشتركة`} />}
        {d.people && <Stat label="المستخدمون" value={number(d.people.users)} hint={`+${number(d.people.new7d)} هذا الأسبوع`} />}
        {d.subscriptions && <Stat label="إيراد الاشتراكات (30 يوم)" value={money(d.subscriptions.revenue30d)} />}
        {d.money && <Stat label="النقد في الصندوق" value={money(d.money.cashOnHand)} hint={`مستحق للأعضاء ${money(d.money.totalDue)}`} />}
      </section>

      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h2 className="mb-3 text-sm font-bold text-muted">{g.label}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.areas.map((a) => (
              <li key={a.href}>
                <Link href={a.href} className="card flex h-full flex-col gap-1 p-5 transition hover:-translate-y-0.5 hover:ring-gold">
                  <span className="font-display text-lg font-bold text-navy">{a.label}</span>
                  <span className="text-sm text-muted">{a.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
