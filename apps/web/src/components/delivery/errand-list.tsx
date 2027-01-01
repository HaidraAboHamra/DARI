import { type DeliveryTask, deliveryHeadline, isLiveDelivery } from '@dari/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/primitives';
import { money, timeAgo } from '@/lib/format';
import { DELIVERY_STATUS_LABEL, DELIVERY_TYPE_LABEL } from '@/lib/labels';

/** What a customer sent a courier for, newest first. */
export function ErrandList({ tasks }: { tasks: DeliveryTask[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link href={`/deliveries/${t.id}`} className="card flex flex-col gap-1.5 p-4 hover:shadow-lg">
            <span className="flex items-center justify-between gap-3">
              <span className="font-semibold text-navy">{DELIVERY_TYPE_LABEL[t.type]}</span>
              <Badge tone={t.status === 'delivered' ? 'success' : isLiveDelivery(t.status) ? 'gold' : 'danger'}>{isLiveDelivery(t.status) ? deliveryHeadline(t) : DELIVERY_STATUS_LABEL[t.status]}</Badge>
            </span>
            {t.itemDescription && <span className="line-clamp-1 text-sm">{t.itemDescription}</span>}
            <span className="text-sm text-muted">{money(t.fee)} · {timeAgo(t.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
