import { hasPlatformPermission, REPORT_EXPORT_LABEL, REPORT_EXPORTS, type ReportExport } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { RangePicker, type RangeParams, rangeQuery } from '@/components/admin/range-picker';
import { PageHeader } from '@/components/ui/primitives';
import { PrintButton } from '@/components/ui/print-button';
import { api } from '@/lib/api';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'التقارير' };

interface ReportTable {
  title: string;
  columns: string[];
  rows: (string | number)[][];
  truncated: boolean;
}

const HINT: Record<ReportExport, string> = {
  orders: 'كل طلب بمبالغه وعمولة داري وصافي المتجر',
  rides: 'كل مشوار بأجرته وعمولته وتقييمه وسبب إلغائه',
  transactions: 'كل حركة في المحافظ (للمطابقة المالية)',
  merchants: 'مبيعات كل متجر ونسبة الإلغاء والعمولة',
  customers: 'إنفاق كل عميل في الفترة وآخر طلب',
};

export default async function Reports({ searchParams }: { searchParams: Promise<RangeParams & { view?: string }> }) {
  const { user } = await requirePermission('/admin/reports', 'reports.view');
  const params = await searchParams;
  const q = rangeQuery(params);
  const allowed = REPORT_EXPORTS.filter((k) => k !== 'transactions' || hasPlatformPermission(user, 'wallet.view') || hasPlatformPermission(user, 'finance.view'));
  const view = allowed.find((k) => k === params.view);
  const table = view ? await api<ReportTable>(`/admin/reports/${view}`, { query: q }) : null;
  const qs = new URLSearchParams(q).toString();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="التقارير والتصدير" subtitle="اختر الفترة، ثم اعرض التقرير أو نزّله لـ Excel" />
      <RangePicker path="/admin/reports" params={params} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {allowed.map((k) => (
          <li key={k} className={`card flex flex-col gap-2 p-4 ${k === view ? 'ring-2 ring-gold' : ''}`}>
            <span className="font-display text-lg font-bold text-navy">{REPORT_EXPORT_LABEL[k]}</span>
            <span className="text-sm text-muted">{HINT[k]}</span>
            <span className="mt-auto flex gap-2 pt-2">
              <Link href={`/admin/reports?${qs}&view=${k}`} className="rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-sand hover:ring-gold">
                عرض
              </Link>
              <a href={`/admin/reports/export/${k}?${qs}`} className="rounded-full bg-navy px-4 py-2 text-sm font-semibold text-ivory" download>
                تنزيل Excel
              </a>
            </span>
          </li>
        ))}
      </ul>

      {table && (
        <section className="card flex flex-col gap-3 p-4" aria-label={table.title}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-navy">{table.title}</h2>
            <span className="flex items-center gap-3 text-sm text-muted">
              {table.rows.length.toLocaleString('ar-SY')} سطر{table.rows.length > 200 && ' (يظهر أول 200، التنزيل يحوي الكل)'}
              <PrintButton />
            </span>
          </div>
          {table.rows.length === 0 ? (
            <p className="text-sm text-muted">لا بيانات في هذه الفترة</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-ivory/70 text-right text-muted">
                  <tr>{table.columns.map((c) => <th key={c} className="whitespace-nowrap p-2 font-semibold">{c}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-sand/60">
                  {table.rows.slice(0, 200).map((r, i) => (
                    <tr key={i}>
                      {r.map((v, j) => (
                        <td key={j} className={`whitespace-nowrap p-2 ${typeof v === 'number' ? 'tabular-nums' : ''}`}>{typeof v === 'number' ? v.toLocaleString('ar-SY') : v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
