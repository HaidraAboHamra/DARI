import { auditActionLabel, auditSummary, type AuditRow } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';


export const metadata: Metadata = { title: 'سجل العمليات' };

/** Who did what and when: every sensitive action across the platform. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await requirePermission('/admin/audit', 'audit.view');
  const { before } = await searchParams;
  const rows = await api<AuditRow[]>('/admin/audit', { query: { limit: 50, ...(before && { before }) } });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="سجل العمليات" subtitle="كل إجراء حساس: من قام به، على ماذا، ومتى" />
      {rows.length === 0 ? (
        <EmptyState title="لا عمليات مسجلة" />
      ) : (
        <ul className="card divide-y divide-sand">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-4 text-sm">
              <span className="font-bold text-navy">{auditActionLabel(a.action)}</span>
              {a.businessName && <span className="text-muted">· {a.businessName}</span>}
              <span className="text-muted">{auditSummary(a)}</span>
              <span className="ms-auto text-xs text-muted">
                {a.actor ? (a.actor.name ?? a.actor.phone) : 'النظام'} · {timeAgo(a.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rows.length === 50 && (
        <Link href={`/admin/audit?before=${rows.at(-1)!.id}`} className="self-center font-semibold text-gold-deep">
          الأقدم ‹
        </Link>
      )}
    </div>
  );
}
