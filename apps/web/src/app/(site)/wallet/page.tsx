import { TOPUP_CHANNEL_LABEL, TOPUP_STATUS_LABEL, WALLET_TX_LABEL, type WalletOverview } from '@dari/contracts';
import type { Metadata } from 'next';
import { Badge, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money, timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';
import { MoveForm, TopupForm } from './wallet-forms';

export const metadata: Metadata = { title: 'محفظة داري' };

/** «محفظة داري»: balance, top-up by mobile money, transfers, and cash-in for agents and drivers. */
export default async function WalletPage() {
  await requireUser('/wallet');
  const w = await api<WalletOverview>('/wallet');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="محفظة داري" subtitle="ادفع بضغطة في داري: المشاوير، الطلبات، والتحويل للأصدقاء" />
      <section className="night-panel flex flex-wrap items-end justify-between gap-4 rounded-[var(--radius-card)] bg-navy p-6 text-ivory">
        <div>
          <p className="text-sm text-ivory/70">رصيدك</p>
          <p className={`font-display text-4xl font-bold ${w.balance < 0 ? 'text-[#F2A28F]' : 'text-champagne'}`}>{money(w.balance)}</p>
          {w.creditLimit > 0 && <p className="text-sm text-ivory/70">{w.balance < 0 ? 'نقد مستحق لداري' : 'يمكن أن ينزل'} · الحد {money(w.creditLimit)}</p>}
        </div>
        {w.cashIn && <span className="rounded-full bg-champagne px-3 py-1 text-sm font-bold text-navy">نقطة شحن معتمدة · {w.cashIn.label}</span>}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <SectionHeader title="اشحن رصيدك" />
          <TopupForm channels={w.channels} minTopup={w.minTopup} />
        </section>
        <section className="card p-5">
          <SectionHeader title="حوّل لصديق" />
          <MoveForm kind="transfer" />
        </section>
        {w.cashIn && (
          <section className="card p-5 lg:col-span-2">
            <SectionHeader title="اشحن رصيد زبون (دفع لك نقداً)" />
            <MoveForm kind="cash-in" />
          </section>
        )}
      </div>

      {w.topups.length > 0 && (
        <section>
          <SectionHeader title="طلبات الشحن" count={w.topups.length} />
          <ul className="card divide-y divide-sand">
            {w.topups.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
                <span className="flex-1 font-semibold text-navy">{money(t.amount)} · {TOPUP_CHANNEL_LABEL[t.channel]}</span>
                <span className="text-sm text-muted" dir="ltr">{t.reference}</span>
                <Badge tone={t.status === 'approved' ? 'success' : t.status === 'rejected' ? 'danger' : 'gold'}>{TOPUP_STATUS_LABEL[t.status]}</Badge>
                {t.note && <p className="basis-full text-sm text-danger">{t.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionHeader title="آخر الحركات" />
        {w.entries.length === 0 ? (
          <p className="card p-6 text-center text-muted">لا حركات بعد.</p>
        ) : (
          <ul className="card divide-y divide-sand">
            {w.entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{WALLET_TX_LABEL[e.kind]}</p>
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
