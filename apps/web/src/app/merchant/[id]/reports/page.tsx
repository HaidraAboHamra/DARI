import type { BalanceSheet, ErpAccount, ProfitAndLoss } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { paidOrNull } from '@/lib/paid';

const RANGES = { month: 'هذا الشهر', last: 'الشهر الماضي', year: 'هذه السنة' } as const;
type Range = keyof typeof RANGES;
/** The books keep Salamiyah dates, whatever the server's clock zone. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());

function period(range: Range, today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const pad = (n: number) => String(n).padStart(2, '0');
  if (range === 'year') return { from: `${y}-01-01`, to: today };
  if (range === 'last') {
    const ly = m === 1 ? y - 1 : y;
    const lm = m === 1 ? 12 : m - 1;
    const days = new Date(Date.UTC(ly, lm, 0)).getUTCDate();
    return { from: `${ly}-${pad(lm)}-01`, to: `${ly}-${pad(lm)}-${pad(days)}` };
  }
  return { from: `${y}-${pad(m)}-01`, to: today };
}

function Lines({ title, rows, total }: { title: string; rows: { account: ErpAccount; amount: number }[]; total: number }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between bg-ivory px-4 py-3 text-sm font-semibold text-navy"><span>{title}</span><span className="tabular-nums">{money(total)}</span></div>
      <ul className="divide-y divide-sand/70 text-sm">
        {rows.filter((r) => r.amount !== 0).map((r) => (
          <li key={r.account.id} className="flex items-center justify-between px-4 py-2.5">
            <span><span className="text-muted tabular-nums">{r.account.code}</span> {r.account.name}</span>
            <span className="tabular-nums">{money(r.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** التقارير: profit and loss for a period and the balance sheet today. */
export default async function ReportsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  const { id } = await params;
  const raw = (await searchParams).range;
  const range: Range = raw === 'last' || raw === 'year' ? raw : 'month';
  const base = `/merchant/businesses/${id}/erp/reports`;
  const [pl, bs] = await Promise.all([
    paidOrNull(api<ProfitAndLoss>(`${base}/profit-and-loss`, { query: period(range, today()) })),
    paidOrNull(api<BalanceSheet>(`${base}/balance-sheet`)),
  ]);
  if (!pl || !bs) return <PaidGate businessId={id} title="التقارير المالية خدمة مدفوعة" hint="الأرباح والخسائر، الميزانية، وقيمة البضاعة — محسوبة تلقائياً من مبيعاتك ومشترياتك." />;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <SectionHeader title="الأرباح والخسائر" />
        <div className="flex flex-wrap gap-2">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <Link key={r} href={`/merchant/${id}/reports?range=${r}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${range === r ? 'bg-navy text-champagne' : 'border border-sand bg-white text-navy'}`}>{RANGES[r]}</Link>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="الإيرادات" value={money(pl.totalIncome)} />
          <Stat label="المصاريف والتكاليف" value={money(pl.totalExpenses)} />
          <Stat label={pl.net >= 0 ? 'صافي الربح' : 'صافي الخسارة'} value={money(Math.abs(pl.net))} hint={`${pl.from ?? ''} ← ${pl.to}`} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Lines title="الإيرادات" rows={pl.income} total={pl.totalIncome} />
          <Lines title="المصاريف" rows={pl.expenses} total={pl.totalExpenses} />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader title={`الميزانية في ${bs.at}`} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Lines title="الأصول" rows={bs.assets} total={bs.totalAssets} />
          <div className="flex flex-col gap-4">
            <Lines title="الالتزامات" rows={bs.liabilities} total={bs.liabilities.reduce((s, r) => s + r.amount, 0)} />
            <Lines title="حقوق الملكية" rows={[...bs.equity]} total={bs.equity.reduce((s, r) => s + r.amount, 0) + bs.currentEarnings} />
            <p className="text-sm text-muted">منها أرباح الفترة غير المُقفلة: <span className="tabular-nums">{money(bs.currentEarnings)}</span> · المجموع {money(bs.totalLiabilitiesAndEquity)}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
