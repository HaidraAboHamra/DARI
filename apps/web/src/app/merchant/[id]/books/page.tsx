import { AGING_BUCKET_LABEL, type AgingRow, type ErpOverview, formatMoney } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { Badge, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, money, number } from '@/lib/format';
import { paidOrNull } from '@/lib/paid';
import { NewPartyForm, RateForm } from './forms';

const BUCKET_TONE = ['neutral', 'gold', 'danger', 'danger'] as const;

/** الحسابات والديون: the money position and the debts book, oldest debts first. */
export default async function BooksPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ side?: string }> }) {
  const { id } = await params;
  const side = (await searchParams).side === 'supplier' ? 'supplier' : 'customer';
  const base = `/merchant/businesses/${id}/erp`;
  const [overview, aging] = await Promise.all([
    paidOrNull(api<ErpOverview>(base)),
    paidOrNull(api<AgingRow[]>(`${base}/reports/aging`, { query: { kind: side } })),
  ]);
  if (!overview || !aging) {
    return <PaidGate businessId={id} title="دفتر الديون والحسابات خدمة مدفوعة" hint="سجّل ديون الزبائن ومستحقات الموردين بالليرة والدولار، وذكّرهم بضغطة عبر واتساب أو تطبيق داري." />;
  }
  const usd = overview.rates.find((r) => r.currency === 'USD');
  const buckets = [0, 1, 2, 3].map((i) => aging.reduce((s, r) => s + Math.abs(r.buckets[i]!), 0));

  return (
    <div className="flex flex-col gap-8">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.cash.map((c) => <Stat key={c.currency} label={c.currency === 'USD' ? 'الصندوق بالدولار' : 'الصندوق بالليرة'} value={formatMoney(c.amount, c.currency)} />)}
        <Stat label="لنا عند الزبائن" value={money(overview.receivable)} />
        <Stat label="علينا للموردين" value={money(overview.payable)} />
        <Stat label="أرباح الشهر" value={money(overview.monthIncome - overview.monthExpenses)} hint={`إيرادات ${money(overview.monthIncome)}`} />
      </section>

      <section className="card p-5">
        <RateForm businessId={id} current={usd?.rate} />
        <p className="mt-2 text-xs text-muted">{usd ? `المعتمد: ${money(usd.rate)} منذ ${usd.date}. ` : ''}يُستعمل لقبض الدولار في الكاشير وتحويل الديون بالدولار إلى الليرة في التقارير.</p>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader title="دفتر الديون" />
        <div className="flex gap-2">
          {(['customer', 'supplier'] as const).map((s) => (
            <Link key={s} href={`/merchant/${id}/books?side=${s}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${side === s ? 'bg-navy text-champagne' : 'border border-sand bg-white text-navy'}`}>
              {s === 'customer' ? 'لنا (الزبائن)' : 'علينا (الموردون)'}
            </Link>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {buckets.map((b, i) => <Stat key={i} label={AGING_BUCKET_LABEL[i]!} value={money(b)} />)}
        </div>
        {!aging.length ? (
          <EmptyState title="لا ديون مفتوحة" hint="البيع بالدين من الكاشير، أو حركة «دين على زبون» من صفحة الزبون، تظهر هنا." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-ivory text-right text-muted">
                <tr>
                  <th className="p-3 font-semibold">{side === 'customer' ? 'الزبون' : 'المورد'}</th>
                  <th className="p-3 font-semibold">الرصيد</th>
                  {AGING_BUCKET_LABEL.map((l) => <th key={l} className="p-3 font-semibold">{l}</th>)}
                  <th className="p-3 font-semibold">أقدم دين</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/70">
                {aging.map((r) => {
                  const age = r.buckets.reduce((last, b, i) => (b ? i : last), 0);
                  return (
                    <tr key={r.party.id}>
                      <td className="p-3">
                        <Link href={`/merchant/${id}/books/${r.party.id}`} className="font-semibold text-navy underline-offset-4 hover:underline">{r.party.name}</Link>
                        {r.party.phone && <div className="text-xs text-muted" dir="ltr">{localPhone(r.party.phone)}</div>}
                      </td>
                      <td className="p-3 font-semibold tabular-nums">{money(Math.abs(r.total))}</td>
                      {r.buckets.map((b, i) => <td key={i} className="p-3 tabular-nums text-muted">{b ? money(Math.abs(b)) : '—'}</td>)}
                      <td className="p-3">{r.oldestDays != null ? <Badge tone={BUCKET_TONE[age]}>{number(r.oldestDays)} يوماً</Badge> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold text-navy">{side === 'customer' ? 'زبون جديد' : 'مورد جديد'}</h2>
        <NewPartyForm businessId={id} kind={side} />
      </section>
    </div>
  );
}
