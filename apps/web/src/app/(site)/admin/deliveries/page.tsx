import { ADMIN_DELIVERY_FILTERS, type AdminCourier, type AdminDelivery, type AdminDeliveryFilter, COURIER_VEHICLE_LABEL, DELIVERY_FAIL_LABEL, type DeliveryFailReason, type DeliveryStatus, type Page, roadKm } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { dayAndClock, localPhone, minutesText, money, number } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { DELIVERY_STATUS_LABEL, DELIVERY_TYPE_LABEL } from '@/lib/labels';
import { type CourierOption, DeliveryDesk } from './forms';

export const metadata: Metadata = { title: 'التوصيل' };

const FILTER_LABEL: Record<AdminDeliveryFilter, string> = { live: 'الجارية', unassigned: 'بلا مندوب', failed: 'تعذّر تسليمها', done: 'المكتملة', all: 'الكل' };
const TONE: Record<DeliveryStatus, 'gold' | 'success' | 'danger' | 'neutral' | 'navy'> = { requested: 'danger', assigned: 'gold', picked_up: 'navy', delivered: 'success', failed: 'danger', cancelled: 'neutral' };

/** Couriers for one delivery: those at work first, nearest to the pickup first. */
function options(d: AdminDelivery, couriers: AdminCourier[]): CourierOption[] {
  const from = d.pickup.location;
  return couriers
    .map((c) => ({ c, km: from && c.location ? roadKm(from, c.location) : null }))
    .sort((a, b) => Number(b.c.online) - Number(a.c.online) || (a.km ?? 99) - (b.km ?? 99))
    .map(({ c, km }) => ({ id: c.userId, label: [c.name ?? localPhone(c.phone), c.online ? 'متصل' : 'غير متصل', km !== null && `يبعد ${number(km)} كم`, c.active > 0 && `معه ${number(c.active)}`].filter(Boolean).join(' · ') }));
}

function Row({ d, couriers, manage }: { d: AdminDelivery; couriers: AdminCourier[]; manage: boolean }) {
  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {d.orderId ? <Link href={`/admin/orders/${d.orderId}`} dir="ltr" className="font-bold text-navy underline">{d.number}</Link> : <b dir="ltr" className="text-navy">{d.number}</b>}
        <Badge tone={TONE[d.status]}>{DELIVERY_STATUS_LABEL[d.status]}</Badge>
        <span className="text-sm text-muted">{DELIVERY_TYPE_LABEL[d.type]} · منذ {minutesText(d.minutes)}</span>
        {d.scheduledFor && <Badge tone="gold">{dayAndClock(d.scheduledFor)}</Badge>}
      </div>
      <p className="text-sm">{d.shop?.name ?? d.pickup.text} ← {d.dropoff.text}</p>
      {!d.orderId && d.itemDescription && <p className="text-sm text-muted">{d.itemDescription}</p>}
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span>الزبون {d.customer.name ?? '—'} <a href={`tel:${d.customer.phone}`} dir="ltr" className="text-gold-deep">{d.customer.phone}</a></span>
        {d.shop?.phone && <span>المحل <a href={`tel:${d.shop.phone}`} dir="ltr" className="text-gold-deep">{d.shop.phone}</a></span>}
        {d.courier ? (
          <span>المندوب {d.courier.name} {d.courier.phone && <a href={`tel:${d.courier.phone}`} dir="ltr" className="text-gold-deep">{d.courier.phone}</a>}{d.etaMinutes !== null && ` · يصل خلال ${minutesText(d.etaMinutes)}`}</span>
        ) : (
          d.status === 'requested' && <span>{d.provider === 'shop' ? 'يوصلها المحل' : d.asked ? `سألنا ${number(d.asked)} ولم يقبل أحد` : 'لا مندوب متصل قريب'}</span>
        )}
      </p>
      <p className="text-sm">
        الأجرة <b>{money(d.fee)}</b> · لداري {money(d.commission)} · {d.payment === 'wallet' ? 'مدفوعة من المحفظة' : `يقبض المندوب ${money(d.collect)}`}
        {d.failReason && <b className="text-danger"> · {DELIVERY_FAIL_LABEL[d.failReason as DeliveryFailReason] ?? d.failReason}</b>}
        {d.cancelReason && <span className="text-danger"> · {d.cancelReason}</span>}
        {d.rating !== null && ` · تقييم ${number(d.rating)} من ٥`}
      </p>
      {manage && <DeliveryDesk delivery={d} couriers={options(d, couriers)} />}
    </li>
  );
}

/** Every delivery in the city, and the hand on the wheel when the automatic way is not enough. */
export default async function AdminDeliveries({ searchParams }: { searchParams: Promise<{ filter?: string; cursor?: string }> }) {
  const { can } = await requirePermission('/admin/deliveries', 'orders.view');
  const p = await searchParams;
  const filter = ADMIN_DELIVERY_FILTERS.find((f) => f === p.filter) ?? 'live';
  const [page, couriers] = await Promise.all([
    api<Page<AdminDelivery>>('/admin/deliveries', { query: { filter, cursor: p.cursor, limit: 30 } }),
    api<AdminCourier[]>('/admin/couriers', { query: { status: 'approved' } }),
  ]);
  const online = couriers.filter((c) => c.online);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="التوصيل" subtitle="البحث عن المندوب تلقائي؛ تدخّل هنا عند الحاجة">
        <ButtonLink href="/admin/couriers" variant="secondary">المندوبون</ButtonLink>
      </PageHeader>
      <p className="text-sm text-muted">{online.length ? `متصل الآن: ${online.map((c) => `${c.name ?? localPhone(c.phone)} (${COURIER_VEHICLE_LABEL[c.vehicle]})`).join('، ')}` : 'لا مندوب متصل الآن.'}</p>
      <nav aria-label="تصفية التوصيلات" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {ADMIN_DELIVERY_FILTERS.map((f) => (
          <Link key={f} href={`/admin/deliveries?filter=${f}`} aria-current={f === filter ? 'true' : undefined} className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold ${f === filter ? 'bg-navy text-ivory' : 'bg-white ring-1 ring-sand hover:ring-gold'}`}>{FILTER_LABEL[f]}</Link>
        ))}
      </nav>
      {page.items.length === 0 ? <EmptyState title="لا توصيلات هنا" /> : <ul className="card divide-y divide-sand">{page.items.map((d) => <Row key={d.id} d={d} couriers={couriers} manage={can('orders.manage')} />)}</ul>}
      {page.nextCursor && <ButtonLink href={`/admin/deliveries?filter=${filter}&cursor=${encodeURIComponent(page.nextCursor)}`} variant="secondary" className="self-center">الأقدم</ButtonLink>}
    </div>
  );
}
