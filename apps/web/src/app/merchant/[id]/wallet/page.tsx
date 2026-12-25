import { type BusinessWallet, WALLET_TX_LABEL, type WalletTxKind, WITHDRAWAL_CHANNEL_LABEL, WITHDRAWAL_STATUS_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import { WithdrawForm } from '@/app/(site)/wallet/wallet-forms';
import { Badge, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money, timeAgo } from '@/lib/format';

export const metadata: Metadata = { title: 'محفظة داري للمنشأة' };

/** The shop's Dari wallet: wallet-order earnings, commissions on cash orders, and withdrawals. */
export default async function BusinessWalletPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const w = await api<BusinessWallet>(`/businesses/${id}/wallet`);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="الرصيد" value={<span className={w.balance < 0 ? 'text-danger' : ''}>{money(w.balance)}</span>} hint={w.balance < 0 ? 'عمولات طلبات نقدية مستحقة لداري' : 'أرباح طلبات المحفظة'} />
        <Stat label="عمولة داري (30 يوماً)" value={money(w.commission30d)} />
        <Stat label="حد الدين المسموح" value={money(w.creditLimit)} />
      </div>
      {w.balance > 0 && (
        <section className="card p-5">
          <SectionHeader title="اسحب أرباح المنشأة" />
          <WithdrawForm businessId={id} max={w.balance} />
        </section>
      )}
      {w.balance < 0 && (
        <p className="card p-4 text-sm text-muted">
          الرصيد السالب هو عمولة داري على الطلبات التي قبضتها نقداً. يُسدَّد تلقائياً من أرباح طلبات المحفظة القادمة، أو نقداً في مكتب داري.
        </p>
      )}
      {w.withdrawals.length > 0 && (
        <section>
          <SectionHeader title="طلبات السحب" count={w.withdrawals.length} />
          <ul className="card divide-y divide-sand text-sm">
            {w.withdrawals.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 p-4">
                <span className="flex-1 font-semibold text-navy">{money(x.amount)} · {WITHDRAWAL_CHANNEL_LABEL[x.channel]}</span>
                <span className="text-muted">{timeAgo(x.createdAt)}</span>
                <Badge tone={x.status === 'paid' ? 'success' : x.status === 'rejected' ? 'danger' : 'gold'}>{WITHDRAWAL_STATUS_LABEL[x.status]}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <SectionHeader title="الحركات" />
        {w.entries.length === 0 ? (
          <p className="card p-6 text-center text-muted">لا حركات بعد. تظهر هنا أرباح الطلبات المدفوعة بالمحفظة والعمولات.</p>
        ) : (
          <ul className="card divide-y divide-sand">
            {w.entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{WALLET_TX_LABEL[e.kind as WalletTxKind] ?? e.kind}</p>
                  <p className="truncate text-sm text-muted">{[e.memo, timeAgo(e.createdAt)].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={`font-semibold ${e.amount > 0 ? 'text-success' : 'text-navy'}`}>{e.amount > 0 ? '+' : '−'}{money(Math.abs(e.amount))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
