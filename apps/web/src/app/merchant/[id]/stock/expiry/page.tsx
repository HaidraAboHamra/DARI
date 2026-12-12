import { arabicDays, EXPIRY_BUCKET_LABEL, type ExpiryBucket, type ExpiryReport } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { BackLink } from '@/components/ui/back-link';
import { EmptyState } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money, number } from '@/lib/format';
import { paidOrNull } from '@/lib/paid';
import { WriteOffButton } from './write-off';

export const metadata = { title: 'لوحة الصلاحية' };

const TONE: Record<ExpiryBucket, string> = {
  expired: 'border-danger bg-danger/5 text-danger',
  month: 'border-gold bg-gold/10 text-gold-deep',
  quarter: 'border-champagne bg-champagne/20 text-navy',
  later: 'border-sand bg-white text-muted',
};

/** Every lot in stock by how soon it expires (pharmacies, food): see the loss coming, write off what is gone. */
export default async function ExpiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ b?: string }> }) {
  const { id } = await params;
  const { b } = await searchParams;
  const report = await paidOrNull(api<ExpiryReport>(`/merchant/businesses/${id}/inventory/expiry`));
  if (!report) return <PaidGate businessId={id} title="لوحة الصلاحية ضمن خدمة المخزون" hint="تنبيه قبل انتهاء كل دفعة، وإتلاف المنتهي بضغطة مع تسجيل الخسارة." />;
  const bucket = (report.buckets.some((x) => x.bucket === b) ? b : report.buckets.find((x) => x.lots > 0 && x.bucket !== 'later')?.bucket ?? 'later') as ExpiryBucket;
  const lots = report.lots.filter((l) => l.bucket === bucket);

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={`/merchant/${id}/stock`}>المخزون</BackLink>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="ملخص الصلاحية">
        {report.buckets.map((x) => (
          <Link
            key={x.bucket}
            href={`?b=${x.bucket}`}
            aria-current={x.bucket === bucket ? 'true' : undefined}
            className={`flex flex-col gap-1 rounded-[var(--radius-card)] border-2 p-4 ${TONE[x.bucket]} ${x.bucket === bucket ? 'shadow-[var(--shadow-card)]' : 'border-opacity-40'}`}
          >
            <span className="text-sm font-semibold">{EXPIRY_BUCKET_LABEL[x.bucket]}</span>
            <span className="font-display text-2xl font-bold">{number(x.lots)} <span className="font-sans text-sm font-semibold">دفعة</span></span>
            <span className="text-xs">قيمتها {money(x.value)}</span>
          </Link>
        ))}
      </section>

      {lots.length === 0 ? (
        <EmptyState title="لا دفعات هنا" hint={bucket === 'expired' ? 'لا شيء منتهي الصلاحية في المخزون.' : 'سجّل رقم الدفعة وتاريخ الانتهاء في فاتورة الشراء لتظهر هنا.'} />
      ) : (
        <ul className="card divide-y divide-sand/70">
          {lots.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{l.product.name}</p>
                <p className="text-sm text-muted" dir="auto">
                  {[l.genericName, `دفعة ${l.lot}`, l.warehouse.name].filter(Boolean).join(' · ')}
                </p>
              </div>
              <span className="text-sm tabular-nums">{number(l.qty)} · {money(l.value)}</span>
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${TONE[l.bucket]}`}>
                {l.expiresOn ?? 'بلا تاريخ'}
                {l.daysLeft !== null && (l.daysLeft < 0 ? ` · منذ ${arabicDays(l.daysLeft, number)}` : ` · بعد ${arabicDays(l.daysLeft, number)}`)}
              </span>
              {l.bucket === 'expired' && <WriteOffButton businessId={id} lot={{ productId: l.product.id, warehouseId: l.warehouse.id, lot: l.lot, qty: l.qty, name: l.product.name }} />}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">الكاشير يبيع تلقائياً من الدفعة الأقرب انتهاءً، ويتخطّى المنتهية. إن اضطر للبيع منها تُعلَّم الفاتورة للمراجعة.</p>
    </div>
  );
}
