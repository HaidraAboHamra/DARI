import { formatMoney, type MerchantToday } from '@dari/contracts';
import Link from 'next/link';
import { money, number } from '@/lib/format';

function Cell({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ivory/70">{label}</p>
      <p className={`truncate text-lg font-bold tabular-nums ${accent ? 'text-champagne' : 'text-ivory'}`}>{value}</p>
    </div>
  );
}

/** «يومك»: the owner's day at a glance; sections the business has not subscribed to are left out. */
export function TodayStrip({ businessId, today: t }: { businessId: string; today: MerchantToday }) {
  const lira = t.money?.cash.find((c) => c.currency === 'SYP')?.amount ?? 0;
  const dollars = t.money?.cash.find((c) => c.currency === 'USD')?.amount ?? 0;
  const alerts = [
    t.stock?.lowCount ? { href: `/merchant/${businessId}/stock`, text: `${number(t.stock.lowCount)} صنف قارب النفاد` } : null,
    t.stock?.expiring.length ? { href: `/merchant/${businessId}/stock`, text: `${number(t.stock.expiring.length)} دفعة تقترب صلاحيتها` } : null,
    t.till?.flagged ? { href: `/merchant/${businessId}`, text: `${number(t.till.flagged)} فاتورة كاشير معلّمة للمراجعة` } : null,
    t.money?.topDebtors[0] ? { href: `/merchant/${businessId}/books/${t.money.topDebtors[0].id}`, text: `أكبر دين: ${t.money.topDebtors[0].name} ${money(t.money.topDebtors[0].balance)}` } : null,
  ].filter((a): a is { href: string; text: string } => a !== null);

  return (
    <section className="rounded-3xl bg-navy p-5 text-ivory">
      <div className="mb-4 flex items-center gap-3">
        <h2 className="flex-1 font-display text-xl font-bold text-champagne">يومك</h2>
        {t.rate && <span className="text-sm text-champagne">الدولار {number(t.rate)} ل.س</span>}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {t.till && <Cell label="مبيعات المحل" value={money(t.till.netSales)} />}
        {t.till && <Cell label="ربح المحل" value={money(t.till.grossProfit)} accent />}
        <Cell label={`طلبات أونلاين (${number(t.online.orders)})`} value={money(t.online.revenue)} />
        {t.money && <Cell label="في الصندوق" value={dollars ? `${money(lira)} + ${formatMoney(dollars, 'USD')}` : money(lira)} />}
        {t.money && <Cell label="لنا عند الزبائن" value={money(t.money.receivable)} accent />}
        {t.money && <Cell label="علينا للموردين" value={money(t.money.payable)} />}
      </div>
      {!!alerts.length && (
        <div className="mt-4 flex flex-wrap gap-2">
          {alerts.map((a) => <Link key={a.text} href={a.href} className="rounded-full border border-champagne/40 px-3 py-1 text-xs text-champagne hover:bg-navy-soft">{a.text}</Link>)}
        </div>
      )}
    </section>
  );
}
