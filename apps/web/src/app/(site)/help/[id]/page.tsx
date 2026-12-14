import { SUPPORT_CATEGORY_LABEL, SUPPORT_STATUS_LABEL, type SupportTicket } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { MyReplyForm } from '@/components/admin/ops-forms';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';

export const metadata: Metadata = { title: 'رسالتك للدعم' };

export default async function HelpTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser(`/help/${id}`);
  const t = await api<SupportTicket>(`/support/tickets/${id}`);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <Link href="/help" className="text-sm text-muted hover:text-navy">‹ المساعدة</Link>
      <PageHeader title={t.subject} subtitle={`#${t.number} · ${SUPPORT_CATEGORY_LABEL[t.category]} · ${SUPPORT_STATUS_LABEL[t.status]}`} />
      <ol className="flex flex-col gap-3">
        {t.messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-2xl p-3 text-sm ${m.author.staff ? 'self-start bg-navy text-ivory' : 'self-end bg-white ring-1 ring-sand'}`}>
            <p className="whitespace-pre-line">{m.body}</p>
            <span className={`mt-1 block text-xs ${m.author.staff ? 'text-champagne/80' : 'text-muted'}`}>{m.author.staff ? 'فريق داري' : 'أنت'} · {timeAgo(m.createdAt)}</span>
          </li>
        ))}
      </ol>
      <section className="card p-4">
        <MyReplyForm id={t.id} />
        {(t.status === 'resolved' || t.status === 'closed') && <p className="mt-2 text-xs text-muted">ردّك يعيد فتح الرسالة.</p>}
      </section>
    </div>
  );
}
