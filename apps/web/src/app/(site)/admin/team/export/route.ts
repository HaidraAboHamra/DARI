import { hasPlatformPermission, LEDGER_CATEGORY_LABEL, type LedgerEntry, monthLabelAr, PAYMENT_METHOD_LABEL, type PeriodSummary, toLira } from '@dari/contracts';
import { ApiError, api } from '@/lib/api';
import { currentUser } from '@/lib/session';

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const row = (...cells: (string | number)[]) => cells.map(cell).join(',');

/** Month report for Excel: summary, each member's share, and every ledger entry (UTF-8 with BOM). */
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user || !hasPlatformPermission(user, 'finance.view')) return new Response('Forbidden', { status: 403 });
  const month = new URL(request.url).searchParams.get('month') ?? '';
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response('month=YYYY-MM', { status: 400 });
  try {
    const [p, entries] = await Promise.all([api<PeriodSummary>(`/admin/team/periods/${month}`), api<LedgerEntry[]>('/admin/team/ledger', { query: { month } })]);
    const lines = [
      row(`تقرير أرباح فريق داري — ${monthLabelAr(month)}`, p.status === 'closed' ? 'مُغلق (نهائي)' : 'مفتوح (تقديري)'),
      '',
      row('الدخل بالليرة الجديدة', toLira(p.income)),
      row('المصاريف', toLira(p.expenses)),
      row('صافي الربح', toLira(p.profit)),
      row('خسارة مرحّلة من قبل', toLira(p.lossCarryIn)),
      row('القابل للتوزيع', toLira(p.distributable)),
      '',
      row('القسم', 'النسبة %', 'حصة الشهر', 'مرحّل من قبل', 'المجموع', 'النقاط', 'مرحّل للشهر القادم'),
      ...p.departments.map((d) => row(d.name, d.shareBps / 100, toLira(d.share), toLira(d.carryIn), toLira(d.pool), d.points, toLira(d.carryOut))),
      '',
      row('القسم', 'العضو', 'الجوال', 'النقاط', 'الحصة'),
      ...p.departments.flatMap((d) => d.members.map((m) => row(d.name, m.user.name ?? '', m.user.phone, m.points, toLira(m.amount)))),
      '',
      row('التاريخ', 'النوع', 'التصنيف', 'المبلغ', 'الطريقة', 'الجهة', 'ملاحظة', 'المصدر'),
      ...entries.map((e) =>
        row(e.occurredOn, e.kind === 'income' ? 'دخل' : 'مصروف', LEDGER_CATEGORY_LABEL[e.category], toLira(e.amount), PAYMENT_METHOD_LABEL[e.method], e.counterparty ?? '', e.note ?? '', e.source === 'manual' ? 'يدوي' : 'تلقائي'),
      ),
    ];
    return new Response(`﻿${lines.join('\r\n')}\r\n`, {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="dari-team-${month}.csv"` },
    });
  } catch (err) {
    if (err instanceof ApiError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
