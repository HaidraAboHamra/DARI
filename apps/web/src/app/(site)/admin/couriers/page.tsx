import { type AdminCourier, COURIER_STATUS_LABEL, type CourierStatus, COURIER_VEHICLE_LABEL, type DeliverySettings } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Badge, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, money, number, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { CashForm, DispatchSettingsForm, ReviewCourier, SettleForm } from './forms';

export const metadata: Metadata = { title: 'المندوبون' };

const TONE: Record<CourierStatus, 'success' | 'gold' | 'danger'> = { approved: 'success', pending: 'gold', suspended: 'danger', rejected: 'danger' };

function Row({ c, manage, cash }: { c: AdminCourier; manage: boolean; cash: boolean }) {
  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {c.photoUrl && <img src={c.photoUrl} alt="" className="size-10 rounded-full object-cover" />}
        <Link href={`/admin/customers/${c.userId}`} className="inline-flex min-h-11 items-center font-bold text-navy underline">{c.name ?? 'بدون اسم'}</Link>
        <a href={`tel:${c.phone}`} dir="ltr" className="inline-flex min-h-11 items-center text-sm text-gold-deep">{localPhone(c.phone)}</a>
        <Badge tone={TONE[c.status]}>{COURIER_STATUS_LABEL[c.status]}</Badge>
        {c.online && <Badge tone="success">متصل الآن</Badge>}
        {!c.verified && <Badge tone="danger">رقم غير مؤكّد</Badge>}
      </div>
      <p className="text-sm text-muted">
        {COURIER_VEHICLE_LABEL[c.vehicle]}{c.plate && <> · اللوحة <b dir="ltr" className="text-navy">{c.plate}</b></>}، {number(c.trips)} توصيلة
        {c.rating !== null && ` · تقييمه ${number(c.rating)} من ٥`}
        {c.active > 0 && ` · معه الآن ${number(c.active)}`}
        {c.lastSeenAt && ` · آخر ظهور ${timeAgo(c.lastSeenAt)}`}
        {' · '}الرصيد <b className={c.balance < 0 ? 'text-danger' : 'text-navy'}>{money(c.balance)}</b>
      </p>
      {c.note && <p className="text-sm text-danger">{c.note}</p>}
      {c.status === 'pending' && !c.verified && <p className="text-sm text-gold-deep">أكّد رقمه أولاً من <Link href={`/admin/customers/${c.userId}`} className="underline">ملفه</Link> بعد أن تتصل به وترى أوراقه.</p>}
      {manage && <ReviewCourier courier={c} />}
      {manage && c.status === 'approved' && <CashForm courier={c} />}
      {cash && c.balance < 0 && <SettleForm courier={c} />}
    </li>
  );
}

/** Who delivers for Dari: joining, cash, and the rules of the automatic search. */
export default async function AdminCouriers() {
  const { can } = await requirePermission('/admin/couriers', 'orders.view');
  const [couriers, settings] = await Promise.all([api<AdminCourier[]>('/admin/couriers'), can('settings.manage') ? api<DeliverySettings>('/admin/delivery-settings') : null]);
  const waiting = couriers.filter((c) => c.status === 'pending');
  const rest = couriers.filter((c) => c.status !== 'pending');
  const owed = rest.reduce((sum, c) => sum + Math.max(0, -c.balance), 0);
  const list = (items: AdminCourier[], empty: string) => (items.length ? <ul className="card divide-y divide-sand">{items.map((c) => <Row key={c.userId} c={c} manage={can('orders.manage')} cash={can('wallet.manage')} />)}</ul> : <p className="card p-6 text-center text-muted">{empty}</p>);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="المندوبون" subtitle="الانضمام والنقد وقواعد التوزيع">
        <ButtonLink href="/admin/deliveries" variant="secondary">التوصيلات</ButtonLink>
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="متصلون الآن" value={number(rest.filter((c) => c.online).length)} hint={`من ${number(rest.filter((c) => c.status === 'approved').length)} معتمد`} />
        <Stat label="نقد لداري معهم" value={money(owed)} />
      </div>
      <section>
        <SectionHeader title="طلبات الانضمام" count={waiting.length} />
        {list(waiting, 'لا طلبات جديدة. يسجّل المندوب من: حسابي ← وصّل مع داري.')}
      </section>
      <section>
        <SectionHeader title="المندوبون" count={rest.length} />
        {list(rest, 'لا مندوبين بعد.')}
      </section>
      {settings && (
        <section id="settings" className="card p-5">
          <SectionHeader title="قواعد التوزيع" />
          <DispatchSettingsForm settings={settings} />
        </section>
      )}
    </div>
  );
}
