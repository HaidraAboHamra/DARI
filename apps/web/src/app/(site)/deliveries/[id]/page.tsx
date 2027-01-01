import type { DeliveryTask } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { DeliveryTracker } from '@/components/delivery/tracker';
import { PageHeader } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { money, timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';
import { DELIVERY_TYPE_LABEL } from '@/lib/labels';
import { supportPhone } from '@/lib/support';

export const metadata: Metadata = { title: 'متابعة التوصيلة' };

export default async function DeliveryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/deliveries/${id}`);
  const [task, phone] = await Promise.all([apiOrNull<DeliveryTask>(`/deliveries/${encodeURIComponent(id)}`), supportPhone()]);
  if (!task) notFound();
  if (task.courierId === user.id) redirect('/courier');
  if (task.orderId) redirect(`/orders/${task.orderId}`);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <PageHeader title={DELIVERY_TYPE_LABEL[task.type]} subtitle={`${task.number} · ${timeAgo(task.createdAt)}`} />
      <DeliveryTracker initial={task} supportPhone={phone} />
      <section className="card flex flex-col gap-3 p-5 text-sm">
        {task.itemDescription && <p className="whitespace-pre-wrap text-base text-ink">{task.itemDescription}</p>}
        {task.notes && <p className="text-muted">{task.notes}</p>}
        <dl className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-4"><dt className="text-muted">من</dt><dd className="text-end">{task.pickup.text}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">إلى</dt><dd className="text-end">{task.dropoff.text}</dd></div>
          {task.receipt && !task.receipt.pending && <div className="flex justify-between gap-4"><dt className="text-muted">ثمن المشتريات</dt><dd>{task.receipt.url ? <a href={task.receipt.url} target="_blank" rel="noreferrer" className="text-gold-deep underline">{money(task.receipt.amount)}</a> : money(task.receipt.amount)}</dd></div>}
          <div className="flex justify-between gap-4"><dt className="text-muted">أجرة التوصيل</dt><dd className="font-semibold">{money(task.fee)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted">الدفع</dt><dd>{task.payment === 'wallet' ? 'محفظة داري' : 'نقداً'}</dd></div>
        </dl>
      </section>
    </div>
  );
}
