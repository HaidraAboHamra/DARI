import { type AdminWalletSummary, type BusinessDetail, CASH_IN_KIND_LABEL, type CommissionSettings, type CashInPoint, TOPUP_CHANNEL_LABEL, type TopupRequest, type WalletSettings } from '@dari/contracts';
import type { Metadata } from 'next';
import { BackLink } from '@/components/ui/back-link';
import { Badge, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { money, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { AdjustForm, CommissionsForm, DecideTopup, DisablePoint, PointForm, SettingsForm } from './wallet-admin-forms';

export const metadata: Metadata = { title: 'محافظ داري' };

/** Finance: the top-up queue, cash-in points (agents, drivers), corrections and channel settings. */
export default async function AdminWalletPage() {
  const { can } = await requirePermission('/admin/wallet', 'wallet.view');
  const manage = can('wallet.manage');
  const [summary, pending, points, settings, commissions] = await Promise.all([
    api<AdminWalletSummary>('/admin/wallet/summary'),
    api<TopupRequest[]>('/admin/wallet/topups', { query: { status: 'pending' } }),
    api<CashInPoint[]>('/admin/wallet/points'),
    api<WalletSettings>('/admin/wallet/settings'),
    api<CommissionSettings>('/admin/wallet/commissions'),
  ]);
  // Names for the per-business rates (finance may not browse businesses: ids then).
  const active = Object.keys(commissions.byBusiness).length ? await apiOrNull<BusinessDetail[]>('/admin/businesses', { query: { status: 'active' } }).catch(() => null) : null;
  const businessNames = Object.fromEntries((active ?? []).map((b) => [b.id, b.name]));
  return (
    <div className="flex flex-col gap-8">
      <BackLink href="/admin">لوحة الإدارة</BackLink>
      <PageHeader title="محافظ داري" subtitle="الشحن، نقاط الشحن، والتسويات" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="أرصدة الزبائن (التزام على داري)" value={money(summary.customerBalances)} />
        <Stat label="دخل من التحويلات" value={money(summary.cashIn)} />
        <Stat label="إيراد داري في المحافظ" value={money(summary.revenue)} />
        <Stat label="شحن بانتظار المراجعة" value={money(summary.pendingAmount)} hint={`${summary.pendingTopups} طلب`} />
      </div>

      <section>
        <SectionHeader title="طلبات الشحن بالتحويل" count={pending.length} />
        {pending.length === 0 ? (
          <p className="card p-6 text-center text-muted">لا طلبات بانتظار المراجعة.</p>
        ) : (
          <ul className="card divide-y divide-sand">
            {pending.map((t) => (
              <li key={t.id} className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-display text-lg font-bold text-navy">{money(t.amount)}</span>
                  <Badge tone="gold">{TOPUP_CHANNEL_LABEL[t.channel]}</Badge>
                  <span className="text-sm text-muted">رقم العملية <b className="select-all text-navy" dir="ltr">{t.reference}</b></span>
                  <span className="text-sm text-muted">{t.user?.name ?? 'بدون اسم'} · <span dir="ltr">{t.user?.phone}</span> · {timeAgo(t.createdAt)}</span>
                </div>
                {manage && <DecideTopup id={t.id} />}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">قارن رقم العملية والمبلغ برسالة التحويل على هاتف داري قبل الإضافة. الرقم لا يُقبل مرتين.</p>
      </section>

      <section>
        <SectionHeader title="نقاط الشحن النقدي" count={points.filter((p) => p.active).length} />
        <ul className="card mb-4 divide-y divide-sand">
          {points.length === 0 && <li className="p-6 text-center text-muted">لا نقاط بعد. أضف بقالية أو سائقاً يستلم النقد ويشحن للزبائن.</li>}
          {points.map((p) => (
            <li key={p.userId} className={`flex flex-wrap items-center gap-3 p-4 ${p.active ? '' : 'opacity-60'}`}>
              <div className="min-w-48 flex-1">
                <p className="font-semibold text-navy">{p.label} <Badge>{CASH_IN_KIND_LABEL[p.kind]}</Badge></p>
                <p className="text-sm text-muted">{p.name ?? '—'} · <span dir="ltr">{p.phone}</span> · شحن اليوم {money(p.today)}</p>
              </div>
              <span className={`font-semibold ${p.balance < 0 ? 'text-danger' : 'text-navy'}`}>{p.balance < 0 ? `يحمل نقداً ${money(-p.balance)}` : `رصيد ${money(p.balance)}`}</span>
              <span className="text-sm text-muted">الحد {money(p.creditLimit)}</span>
              {manage && p.active && <DisablePoint userId={p.userId} />}
            </li>
          ))}
        </ul>
        {manage && <div className="card p-5"><PointForm /></div>}
      </section>

      {manage && (
        <>
          <section className="card p-5">
            <SectionHeader title="تسوية رصيد" />
            <p className="mb-3 text-sm text-muted">عندما يسلّم وكيل أو سائق النقد للمكتب، أضف المبلغ لرصيده. كل تسوية تُسجَّل في سجل العمليات.</p>
            <AdjustForm />
          </section>
          <section className="card p-5">
            <SectionHeader title="عمولات المبيعات" />
            <p className="mb-3 text-sm text-muted">
              تُحتسب عند تسليم الطلب على قيمة المبيعات بعد خصم المحل (دون التوصيل). طلبات المحفظة تُقسَم تلقائياً، والطلبات النقدية تصير عمولتها ديناً على محفظة المنشأة.
            </p>
            <CommissionsForm settings={commissions} businesses={businessNames} />
          </section>
          <section className="card p-5">
            <SectionHeader title="قنوات الشحن والحدود" />
            <SettingsForm settings={settings} />
          </section>
        </>
      )}
    </div>
  );
}
