import { type AdminWalletSummary, type BusinessDetail, CASH_IN_KIND_LABEL, type CommissionSettings, type CashInPoint, TOPUP_CHANNEL_LABEL, type TopupRequest, type WalletSettings, type Withdrawal, WITHDRAWAL_CHANNEL_LABEL, type WithdrawalSettings } from '@dari/contracts';
import type { Metadata } from 'next';
import { Badge, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { countText, localPhone, money, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { AdjustForm, CommissionsForm, DecideTopup, DecideWithdrawal, DisablePoint, PointForm, SettingsForm, WithdrawalSettingsForm } from './wallet-admin-forms';

export const metadata: Metadata = { title: 'محافظ داري' };

/** Finance: the top-up queue, cash-in points (agents, drivers), corrections and channel settings. */
export default async function AdminWalletPage() {
  const { can } = await requirePermission('/admin/wallet', 'wallet.view');
  const manage = can('wallet.manage');
  const [summary, pending, points, settings, commissions, withdrawals, withdrawalSettings] = await Promise.all([
    api<AdminWalletSummary>('/admin/wallet/summary'),
    api<TopupRequest[]>('/admin/wallet/topups', { query: { status: 'pending' } }),
    api<CashInPoint[]>('/admin/wallet/points'),
    api<WalletSettings>('/admin/wallet/settings'),
    api<CommissionSettings>('/admin/wallet/commissions'),
    api<Withdrawal[]>('/admin/withdrawals', { query: { status: 'pending' } }),
    api<WithdrawalSettings>('/admin/withdrawals/settings'),
  ]);
  // Names for the per-business rates (finance may not browse businesses: ids then).
  const active = Object.keys(commissions.byBusiness).length ? await apiOrNull<BusinessDetail[]>('/admin/businesses', { query: { status: 'active' } }).catch(() => null) : null;
  const businessNames = Object.fromEntries((active ?? []).map((b) => [b.id, b.name]));
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="محافظ داري" subtitle="الشحن، سحب الأرباح، نقاط الشحن، العمولات والتسويات" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="أرصدة الزبائن (التزام على داري)" value={money(summary.customerBalances)} />
        <Stat label="دخل من التحويلات" value={money(summary.cashIn)} />
        <Stat label="إيراد داري في المحافظ" value={money(summary.revenue)} />
        <Stat label="شحن بانتظار المراجعة" value={money(summary.pendingAmount)} hint={countText(summary.pendingTopups, 'order')} />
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
                  <span className="text-lg font-bold text-navy">{money(t.amount)}</span>
                  <Badge tone="gold">{TOPUP_CHANNEL_LABEL[t.channel]}</Badge>
                  <span className="text-sm text-muted">رقم العملية <b className="select-all text-navy" dir="ltr">{t.reference}</b></span>
                  <span className="text-sm text-muted">{t.user?.name ?? 'بدون اسم'} · <span dir="ltr">{t.user && localPhone(t.user.phone)}</span> · {timeAgo(t.createdAt)}</span>
                </div>
                {manage && <DecideTopup id={t.id} />}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">قارن رقم العملية والمبلغ برسالة التحويل على هاتف داري قبل الإضافة. الرقم لا يُقبل مرتين.</p>
      </section>

      <section id="withdrawals">
        <SectionHeader title="طلبات سحب الأرباح" count={withdrawals.length} />
        {withdrawals.length === 0 ? (
          <p className="card p-6 text-center text-muted">لا طلبات سحب معلّقة.</p>
        ) : (
          <ul className="card divide-y divide-sand">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-lg font-bold text-navy">{money(w.amount)}</span>
                  <Badge tone="gold">{WITHDRAWAL_CHANNEL_LABEL[w.channel]}</Badge>
                  {w.account && <span className="text-sm text-muted">إلى <b className="select-all text-navy" dir="ltr">{w.account}</b></span>}
                  <span className="text-sm text-muted">
                    {w.owner.type === 'business' ? `منشأة ${w.owner.name ?? ''} · ` : ''}
                    {w.requestedBy.name ?? 'بدون اسم'} · <span dir="ltr">{localPhone(w.requestedBy.phone)}</span> · {timeAgo(w.createdAt)}
                  </span>
                </div>
                {manage && <DecideWithdrawal id={w.id} />}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-muted">المبلغ محجوز من رصيد صاحبه منذ الطلب. «رفض» يعيده إليه فوراً.</p>
      </section>

      <section>
        <SectionHeader title="نقاط الشحن النقدي" count={points.filter((p) => p.active).length} />
        <ul className="card mb-4 divide-y divide-sand">
          {points.length === 0 && <li className="p-6 text-center text-muted">لا نقاط بعد. أضف بقالية أو سائقاً يستلم النقد ويشحن للزبائن.</li>}
          {points.map((p) => (
            <li key={p.userId} className={`flex flex-wrap items-center gap-3 p-4 ${p.active ? '' : 'opacity-60'}`}>
              <div className="min-w-48 flex-1">
                <p className="font-semibold text-navy">{p.label} <Badge>{CASH_IN_KIND_LABEL[p.kind]}</Badge></p>
                <p className="text-sm text-muted">{p.name ?? '—'} · <span dir="ltr">{localPhone(p.phone)}</span> · شحن اليوم {money(p.today)}</p>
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
            <SectionHeader title="حدود سحب الأرباح" />
            <WithdrawalSettingsForm settings={withdrawalSettings} />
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
