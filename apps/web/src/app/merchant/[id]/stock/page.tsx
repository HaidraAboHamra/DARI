import { arabicDays, type BusinessDetail, type InventoryItem, type InventorySummary, type Party, type StockBatch, STOCK_UNIT_LABEL } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { Badge, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money, number } from '@/lib/format';
import { paidOrNull } from '@/lib/paid';
import { CountCell, PurchaseForm } from './forms';
import { ItemSettings } from './item-settings';

/** المخزون: stock value and levels, expiring batches, shelf counts and supplier invoices. */
export default async function StockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/merchant/businesses/${id}/inventory`;
  const [summary, items, batches, business, suppliers] = await Promise.all([
    paidOrNull(api<InventorySummary>(base)),
    paidOrNull(api<InventoryItem[]>(`${base}/items`)),
    paidOrNull(api<StockBatch[]>(`${base}/batches`, { query: { withinDays: 60 } })),
    api<BusinessDetail>(`/merchant/businesses/${id}`),
    paidOrNull(api<Party[]>(`/merchant/businesses/${id}/erp/parties`, { query: { kind: 'supplier', limit: 200 } })),
  ]);
  if (!summary || !items || !batches) {
    return <PaidGate businessId={id} title="إدارة المخزون خدمة مدفوعة" hint="كميات وتكلفة كل صنف، تنبيه قبل النفاد وقبل انتهاء الصلاحية، جرد، وفواتير الموردين." />;
  }
  // Pharmacies get active ingredient + prescription; shops get the scale's item code.
  const pack = business.vertical === 'health' ? 'pharmacy' : business.vertical === 'shopping' ? 'grocery' : null;
  const sorted = [...items].sort((a, b) => Number(b.low) - Number(a.low) || a.product.name.localeCompare(b.product.name, 'ar'));

  return (
    <div className="flex flex-col gap-8">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="قيمة البضاعة بالتكلفة" value={money(summary.value)} />
        <Stat label="أصناف متتبَّعة" value={number(summary.items)} />
        <Stat label="قارب النفاد" value={number(summary.low)} />
        <Stat label="صلاحية خلال 30 يوماً" value={number(summary.expiringSoon)} hint={summary.negative ? `${number(summary.negative)} صنف رصيده سالب` : undefined} />
      </section>

      <nav className="flex flex-wrap gap-2" aria-label="أدوات المخزون">
        <Link href={`/merchant/${id}/stock/expiry`} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-navy ring-1 ring-sand hover:ring-gold">
          لوحة الصلاحية {summary.expiringSoon > 0 && <span className="rounded-full bg-danger px-2 text-xs text-white">{number(summary.expiringSoon)}</span>}
        </Link>
        {pack === 'grocery' && (
          <Link href={`/merchant/${id}/stock/scale`} className="inline-flex min-h-10 items-center rounded-full bg-white px-4 text-sm font-semibold text-navy ring-1 ring-sand hover:ring-gold">
            الميزان والملصقات
          </Link>
        )}
      </nav>

      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-semibold text-navy">فاتورة شراء من مورد</h2>
        <PurchaseForm businessId={id} suppliers={(suppliers ?? []).map((s) => ({ id: s.id, name: s.name }))} products={items.map((i) => ({ id: i.product.id, name: i.product.name }))} />
      </section>

      {!!batches.length && (
        <section className="flex flex-col gap-3">
          <SectionHeader title="دفعات تنتهي خلال 60 يوماً" />
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-ivory text-right text-muted">
                <tr><th className="p-3 font-semibold">الصنف</th><th className="p-3 font-semibold">الدفعة</th><th className="p-3 font-semibold">الكمية</th><th className="p-3 font-semibold">تنتهي</th></tr>
              </thead>
              <tbody className="divide-y divide-sand/70">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="p-3 font-semibold text-navy">{b.product.name}</td>
                    <td className="p-3 text-muted">{b.lot}</td>
                    <td className="p-3 tabular-nums">{number(b.qty)}</td>
                    <td className="p-3"><Badge tone={b.daysLeft != null && b.daysLeft <= 14 ? 'danger' : 'gold'}>{b.expiresOn} · {b.daysLeft != null && b.daysLeft < 0 ? 'منتهية' : arabicDays(b.daysLeft ?? 0, number)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <SectionHeader title="الأصناف" />
        {!sorted.length ? <EmptyState title="لا أصناف متتبَّعة بعد" hint="سجّل فاتورة شراء أو رصيداً افتتاحياً ليبدأ تتبّع الكميات." /> : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-ivory text-right text-muted">
                <tr>
                  <th className="p-3 font-semibold">الصنف</th>
                  <th className="p-3 font-semibold">الكمية</th>
                  <th className="p-3 font-semibold">حدّ الطلب</th>
                  <th className="p-3 font-semibold">متوسط التكلفة</th>
                  <th className="p-3 font-semibold">القيمة</th>
                  <th className="p-3 font-semibold">جرد</th>
                  <th className="p-3 font-semibold"><span className="sr-only">إعدادات</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand/70">
                {sorted.map((it) => (
                  <tr key={it.product.id}>
                    <td className="p-3">
                      <span className="font-semibold text-navy">{it.product.name}</span>
                      {it.rxOnly && <Badge tone="danger">وصفة</Badge>}
                      {(it.genericName || it.sku || it.plu) && (
                        <span className="block text-xs text-muted" dir="auto">{[it.genericName, it.sku, it.plu && `ميزان ${it.plu}`].filter(Boolean).join(' · ')}</span>
                      )}
                      {it.nextExpiry && <span className="block text-xs text-muted">أقرب صلاحية {it.nextExpiry}</span>}
                    </td>
                    <td className="p-3 tabular-nums">{number(it.qty)} {STOCK_UNIT_LABEL[it.unit]} {it.low && <Badge tone="danger">منخفض</Badge>}</td>
                    <td className="p-3 tabular-nums text-muted">{it.reorderLevel != null ? number(it.reorderLevel) : '—'}</td>
                    <td className="p-3 tabular-nums">{money(Math.round(it.avgCost))}</td>
                    <td className="p-3 tabular-nums">{money(Math.round(it.value))}</td>
                    <td className="p-3"><CountCell key={it.qty} businessId={id} productId={it.product.id} qty={it.qty} /></td>
                    <td className="p-3"><ItemSettings businessId={id} item={it} pack={pack} /></td>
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
