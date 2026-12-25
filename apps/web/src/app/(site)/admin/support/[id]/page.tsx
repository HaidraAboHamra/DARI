import { SUPPORT_CATEGORY_LABEL, SUPPORT_PRIORITY_LABEL, SUPPORT_STATUS_LABEL, type SupportSummary, type SupportTicket } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TicketReplyForm, TicketUpdateForm } from '@/components/admin/ops-forms';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'تذكرة دعم' };

const when = (iso: string) => new Date(iso).toLocaleString('ar-SY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Damascus' });

export default async function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { can } = await requirePermission(`/admin/support/${id}`, 'support.view');
  const [t, s] = await Promise.all([api<SupportTicket>(`/admin/support/tickets/${id}`), api<SupportSummary>('/admin/support/summary')]);
  const manage = can('support.manage');

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="مسار الصفحة" className="text-sm text-muted">
        <Link href="/admin" className="hover:text-navy">الإدارة</Link> › <Link href="/admin/support" className="hover:text-navy">الدعم</Link> › #{t.number}
      </nav>
      <PageHeader title={t.subject} subtitle={`#${t.number} · ${SUPPORT_CATEGORY_LABEL[t.category]} · فُتحت ${timeAgo(t.createdAt)}`}>
        <div className="flex gap-2">
          <Badge tone={t.priority === 'urgent' ? 'danger' : t.priority === 'high' ? 'gold' : 'neutral'}>{SUPPORT_PRIORITY_LABEL[t.priority]}</Badge>
          <Badge tone={t.overdue ? 'danger' : 'navy'}>{t.overdue ? 'تجاوزت المهلة' : SUPPORT_STATUS_LABEL[t.status]}</Badge>
        </div>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="card flex flex-col gap-4 p-4 lg:col-span-2" aria-label="المحادثة">
          <ol className="flex flex-col gap-3">
            {t.messages.map((m) => (
              <li
                key={m.id}
                className={`max-w-[85%] rounded-2xl p-3 text-sm ${m.internal ? 'self-center border border-dashed border-gold bg-champagne/30' : m.author.staff ? 'self-end bg-navy text-ivory' : 'self-start bg-ivory'}`}
              >
                {m.internal && <span className="mb-1 block text-xs font-bold text-gold-deep">ملاحظة داخلية</span>}
                <p className="whitespace-pre-line">{m.body}</p>
                <span className={`mt-1 block text-xs ${m.author.staff && !m.internal ? 'text-champagne/80' : 'text-muted'}`}>{m.author.name ?? ''} · {when(m.createdAt)}</span>
              </li>
            ))}
          </ol>
          <TicketReplyForm id={t.id} canReply={manage} />
        </section>

        <div className="flex flex-col gap-4">
          <section className="card flex flex-col gap-2 p-4 text-sm">
            <h2 className="font-bold text-navy">صاحب التذكرة</h2>
            <Link href={`/admin/customers/${t.openedBy.id}`} className="font-semibold hover:text-gold-deep">{t.openedBy.name ?? 'بدون اسم'}</Link>
            <a href={`tel:${t.openedBy.phone}`} dir="ltr" className="text-gold-deep">{t.openedBy.phone}</a>
            {t.order && <Link href={`/admin/orders/${t.order.id}`} className="font-semibold text-gold-deep">الطلب {t.order.number} ‹</Link>}
            {t.rideId && <Link href="/admin/rides" className="font-semibold text-gold-deep">المشوار المرتبط ‹</Link>}
            <hr className="border-sand" />
            <span className="text-muted">المهلة: {when(t.dueAt)}</span>
            {t.firstResponseAt && <span className="text-muted">أول رد: {when(t.firstResponseAt)}</span>}
            {t.resolvedAt && <span className="text-muted">حُلّت: {when(t.resolvedAt)}</span>}
          </section>
          {manage && (
            <section className="card flex flex-col gap-3 p-4">
              <h2 className="font-bold text-navy">إدارة التذكرة</h2>
              <TicketUpdateForm id={t.id} status={t.status} priority={t.priority} assigneeId={t.assignee?.id ?? null} agents={s.agents} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
