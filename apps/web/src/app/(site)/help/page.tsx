import { SUPPORT_STATUS_LABEL, type SupportTicketRow } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { OpenTicketForm } from '@/components/admin/ops-forms';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';

export const metadata: Metadata = { title: 'المساعدة' };

/** Anyone can write to Dari's support team and follow the answer here. */
export default async function Help({ searchParams }: { searchParams: Promise<{ orderId?: string; rideId?: string }> }) {
  await requireUser('/help');
  const { orderId, rideId } = await searchParams;
  const mine = await api<SupportTicketRow[]>('/support/tickets');
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title="المساعدة" subtitle="اكتب لنا مشكلتك وسيرد فريق داري هنا وبإشعار" />
      <section className="card p-5">
        <OpenTicketForm orderId={orderId} rideId={rideId} />
      </section>
      {mine.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-bold text-navy">رسائلك السابقة</h2>
          <ul className="card divide-y divide-sand/60">
            {mine.map((t) => (
              <li key={t.id}>
                <Link href={`/help/${t.id}`} className="flex items-center gap-3 p-4 hover:bg-ivory/60">
                  <span className="font-semibold">{t.subject}</span>
                  <span className="ms-auto text-sm text-muted">{SUPPORT_STATUS_LABEL[t.status]}</span>
                  <span className="text-xs text-muted">{timeAgo(t.lastMessageAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
