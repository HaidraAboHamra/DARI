import { BackLink } from '@/components/ui/back-link';
import { formatMoney, JOURNAL_SOURCE_LABEL, PARTY_KIND_LABEL, type PartyStatement, type VoucherKind } from '@dari/contracts';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/ui/primitives';
import { ApiError, api } from '@/lib/api';
import { localPhone, money, timeAgo } from '@/lib/format';
import { RemindButton, VoucherForm } from '../forms';

/** One customer's or supplier's account: balance, every movement, and the actions on it. */
export default async function PartyPage({ params }: { params: Promise<{ id: string; partyId: string }> }) {
  const { id, partyId } = await params;
  const statement = await api<PartyStatement>(`/merchant/businesses/${id}/erp/parties/${partyId}/statement`).catch((err: unknown) => {
    if (err instanceof ApiError && (err.status === 404 || err.code === 'PLAN_FEATURE')) return null;
    throw err;
  });
  if (!statement) notFound();
  const p = statement.party;
  const kinds: VoucherKind[] = [
    ...(p.kind !== 'supplier' ? (['receipt', 'customer_charge'] as const) : []),
    ...(p.kind !== 'customer' ? (['payment', 'supplier_charge'] as const) : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={`/merchant/${id}/books?side=${p.kind === 'supplier' ? 'supplier' : 'customer'}`}>دفتر الديون</BackLink>
      <section className="flex flex-wrap items-start gap-6 rounded-3xl bg-navy p-6 text-ivory">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ivory/70">{PARTY_KIND_LABEL[p.kind]}{p.phone ? ` · ${localPhone(p.phone)}` : ''}</p>
          <h2 className="font-display text-2xl font-bold text-champagne">{p.name}</h2>
          <p className="mt-3 text-sm text-ivory/70">{p.balance === 0 ? 'الحساب مُسدّد' : p.balance > 0 ? 'عليه لنا' : 'له علينا'}</p>
          <p className="text-3xl font-bold tabular-nums text-champagne">{money(Math.abs(p.balance))}</p>
          {p.balances.length > 1 && <p className="text-sm">{p.balances.map((b) => formatMoney(Math.abs(b.amount), b.currency)).join(' + ')}</p>}
          <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-ivory/70">
            {p.creditLimit != null && <span className={p.balance > p.creditLimit ? 'font-semibold text-champagne' : ''}>سقف الدين {money(p.creditLimit)}{p.balance > p.creditLimit ? ' — تجاوزه' : ''}</span>}
            {p.lastRemindedAt && <span>آخر تذكير {timeAgo(p.lastRemindedAt)}</span>}
          </p>
        </div>
        {p.balance > 0 && <div className="w-full sm:w-80"><RemindButton businessId={id} partyId={p.id} /></div>}
      </section>

      <section className="card p-5">
        <h3 className="mb-3 font-semibold text-navy">حركة جديدة</h3>
        <VoucherForm businessId={id} partyId={p.id} kinds={kinds} />
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="font-semibold text-navy">كشف الحساب</h3>
        {!statement.lines.length ? <EmptyState title="لا حركات بعد" /> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="bg-ivory text-right text-muted">
                <tr>
                  <th className="p-3 font-semibold">التاريخ</th>
                  <th className="p-3 font-semibold">البيان</th>
                  <th className="p-3 font-semibold">القيد</th>
                  <th className="p-3 font-semibold">المبلغ</th>
                  <th className="p-3 font-semibold">الرصيد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/70">
                {statement.opening !== 0 && (
                  <tr><td className="p-3" colSpan={4}>رصيد افتتاحي</td><td className="p-3 tabular-nums">{money(statement.opening)}</td></tr>
                )}
                {statement.lines.map((l, i) => (
                  <tr key={`${l.entryNumber}-${i}`}>
                    <td className="p-3 tabular-nums text-muted">{l.date}</td>
                    <td className="p-3">{l.memo || JOURNAL_SOURCE_LABEL[l.source]}</td>
                    <td className="p-3 tabular-nums text-muted">{l.entryNumber}</td>
                    <td className={`p-3 font-semibold tabular-nums ${l.amount > 0 ? 'text-gold-deep' : 'text-success'}`}>
                      {l.amount > 0 ? '+' : '−'}{money(Math.abs(l.amount))}
                      {l.currency !== 'SYP' && <span className="block text-xs font-normal text-muted">{formatMoney(Math.abs(l.amountCurrency), l.currency)}</span>}
                    </td>
                    <td className="p-3 tabular-nums">{money(l.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
