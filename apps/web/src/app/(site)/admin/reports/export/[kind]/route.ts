import { hasPlatformPermission, REPORT_EXPORTS, type ReportExport } from '@dari/contracts';
import { ApiError, api } from '@/lib/api';
import { currentUser } from '@/lib/session';

interface ReportTable {
  title: string;
  from: string;
  to: string;
  columns: string[];
  rows: (string | number)[][];
  truncated: boolean;
}

const cell = (v: string | number) => {
  const s = String(v);
  // Quote separators, and neutralise spreadsheet formulas (=, +, -, @) in text cells.
  const safe = typeof v === 'string' && /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Any report as CSV for Excel (UTF-8 with BOM so Arabic opens correctly). */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await currentUser();
  if (!user || !hasPlatformPermission(user, 'reports.view')) return new Response('Forbidden', { status: 403 });
  const { kind } = await params;
  if (!(REPORT_EXPORTS as readonly string[]).includes(kind)) return new Response('Not found', { status: 404 });
  const url = new URL(request.url);
  const query = Object.fromEntries(['range', 'from', 'to'].map((k) => [k, url.searchParams.get(k) ?? undefined]));
  try {
    const t = await api<ReportTable>(`/admin/reports/${kind as ReportExport}`, { query });
    const lines = [cell(t.title), ...(t.truncated ? [cell('تنبيه: التقرير مقتطع، قلّص الفترة')] : []), '', t.columns.map(cell).join(','), ...t.rows.map((r) => r.map(cell).join(','))];
    return new Response(`﻿${lines.join('\r\n')}\r\n`, {
      headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="dari-${kind}-${t.from}_${t.to}.csv"` },
    });
  } catch (err) {
    if (err instanceof ApiError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
