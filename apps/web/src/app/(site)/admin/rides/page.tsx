import {
  type AdminDriver,
  type AdminRide,
  type AdminRidesSummary,
  DRIVER_STATUS_LABEL,
  isRideActive,
  type Page,
  RIDE_DRIVER_STATUS_LABEL,
  RIDE_PAYMENT_LABEL,
  RIDE_STATUS_LABEL,
  type RideSettings,
  VEHICLE_LABEL,
} from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BackLink } from '@/components/ui/back-link';
import { Badge, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { money, number, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { CancelRide, ReviewDriver, RideSettingsForm } from './rides-admin-forms';

export const metadata: Metadata = { title: 'داري GO' };

function DriverRow({ d, manage }: { d: AdminDriver; manage: boolean }) {
  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-navy">{d.name ?? 'بدون اسم'}</span>
        <span className="text-sm text-muted" dir="ltr">{d.phone}</span>
        <Badge tone={d.status === 'approved' ? 'success' : d.status === 'pending' ? 'gold' : 'danger'}>{DRIVER_STATUS_LABEL[d.status]}</Badge>
        {d.online && <Badge tone="success">متصل الآن</Badge>}
        {d.plan && <Badge tone="gold">مشترك</Badge>}
      </div>
      <p className="text-sm text-muted">
        {VEHICLE_LABEL[d.vehicle.type]} · {d.vehicle.make} {d.vehicle.model} {d.vehicle.color} · اللوحة <b className="text-navy">{d.vehicle.plate}</b> · {number(d.trips)} مشوار
        {d.rating !== null && ` · ★ ${d.rating}`} · الرصيد <b className={d.balance < 0 ? 'text-danger' : 'text-navy'}>{money(d.balance)}</b>
      </p>
      {(d.photoUrl || d.licenseUrl) && (
        <p className="flex gap-3 text-sm">
          {d.photoUrl && <a className="text-gold-deep underline" href={d.photoUrl} target="_blank" rel="noreferrer">صورة المركبة</a>}
          {d.licenseUrl && <a className="text-gold-deep underline" href={d.licenseUrl} target="_blank" rel="noreferrer">الرخصة</a>}
        </p>
      )}
      {manage && <ReviewDriver userId={d.userId} status={d.status} />}
    </li>
  );
}

/** Operations: drivers to approve, rides on the road (and SOS), today's numbers, pricing. */
export default async function AdminRidesPage({ searchParams }: { searchParams: Promise<{ ride?: string }> }) {
  const { can } = await requirePermission('/admin/rides', 'rides.view');
  const manage = can('rides.manage');
  const { ride: focus } = await searchParams;
  const [summary, drivers, recent, settings] = await Promise.all([
    api<AdminRidesSummary>('/admin/rides/summary'),
    api<AdminDriver[]>('/admin/rides/drivers'),
    api<Page<AdminRide>>('/admin/rides', { query: { limit: 50 } }),
    api<RideSettings>('/admin/rides/settings'),
  ]);
  const pending = drivers.filter((d) => d.status === 'pending');
  const others = drivers.filter((d) => d.status !== 'pending');
  const sos = recent.items.filter((r) => r.sos && (isRideActive(r.status) || r.id === focus));
  const live = recent.items.filter((r) => isRideActive(r.status) && !r.sos);
  const past = recent.items.filter((r) => !isRideActive(r.status));

  const rideRow = (r: AdminRide) => (
    <li key={r.id} id={r.id} className={`flex flex-col gap-2 p-4 ${r.id === focus ? 'bg-champagne/30' : ''}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={r.status === 'completed' ? 'success' : r.status === 'cancelled' || r.status === 'no_drivers' ? 'danger' : 'gold'}>{RIDE_DRIVER_STATUS_LABEL[r.status] ? `السائق ${RIDE_DRIVER_STATUS_LABEL[r.status]}` : RIDE_STATUS_LABEL[r.status]}</Badge>
        {r.sos && <Badge tone="danger">🚨 طوارئ</Badge>}
        <span className="font-display font-bold text-navy">{money(r.fare)}</span>
        <span className="text-sm text-muted">{VEHICLE_LABEL[r.vehicleType]} · {RIDE_PAYMENT_LABEL[r.payment]} · عمولة {money(r.commission)} · {timeAgo(r.createdAt)}</span>
      </div>
      <p className="text-sm text-navy">من {r.pickup.text} إلى {r.dropoff.text} · {r.distanceKm} كم</p>
      <p className="text-sm text-muted">
        الراكب {r.rider.name ?? '—'} <span dir="ltr">{r.rider.phone}</span>
        {r.driver && <> · السائق {r.driver.name} <span dir="ltr">{r.driver.phone}</span> · {r.driver.vehicle.plate}</>}
        {r.driverRating && ` · تقييم السائق ★${r.driverRating}`}
        {r.cancelReason && ` · سبب الإلغاء: ${r.cancelReason}`}
      </p>
      {manage && isRideActive(r.status) && <CancelRide id={r.id} />}
    </li>
  );

  return (
    <div className="flex flex-col gap-8">
      <BackLink href="/admin">لوحة الإدارة</BackLink>
      <PageHeader title="داري GO" subtitle="السائقون والمشاوير والتسعير" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="مشاوير اليوم" value={number(summary.today.requested)} hint={`${number(summary.today.completed)} مكتمل · ${number(summary.today.noDrivers)} بلا سائق · ${number(summary.today.cancelled)} ملغى`} />
        <Stat label="أجور اليوم" value={money(summary.today.fares)} hint={`عمولة داري ${money(summary.today.commission)}`} />
        <Stat label="سائقون متصلون" value={number(summary.drivers.online)} hint={`${number(summary.drivers.approved)} معتمد · ${number(summary.drivers.subscribed)} مشترك`} />
        <Stat label="على الطريق الآن" value={number(summary.active)} hint={summary.sos ? `🚨 ${summary.sos} بلاغ طوارئ اليوم` : 'لا بلاغات طوارئ'} />
      </div>

      {sos.length > 0 && (
        <section>
          <SectionHeader title="🚨 بلاغات الطوارئ" count={sos.length} />
          <p className="mb-2 text-sm text-danger">اتصل بالراكب والسائق فوراً. الشرطة 112 · الإسعاف 110.</p>
          <ul className="card divide-y divide-sand border-2 border-danger">{sos.map(rideRow)}</ul>
        </section>
      )}

      <section>
        <SectionHeader title="طلبات انضمام السائقين" count={pending.length} />
        {pending.length === 0 ? (
          <p className="card p-6 text-center text-muted">لا طلبات جديدة. يسجّل السائق من التطبيق: حسابي ← داري GO للسائقين.</p>
        ) : (
          <ul className="card divide-y divide-sand">{pending.map((d) => <DriverRow key={d.userId} d={d} manage={manage} />)}</ul>
        )}
        <p className="mt-2 text-sm text-muted">الاعتماد يجعل السائق نقطة شحن نقدي، ويمنحه حداً لعمولات المشاوير النقدية ({money(settings.driverCreditLimit)}).</p>
      </section>

      <section>
        <SectionHeader title="مشاوير جارية" count={live.length} />
        {live.length === 0 ? <p className="card p-6 text-center text-muted">لا مشاوير على الطريق الآن.</p> : <ul className="card divide-y divide-sand">{live.map(rideRow)}</ul>}
      </section>

      <section>
        <SectionHeader title="السائقون" count={others.length} />
        {others.length === 0 ? <p className="card p-6 text-center text-muted">لا سائقين بعد.</p> : <ul className="card divide-y divide-sand">{others.map((d) => <DriverRow key={d.userId} d={d} manage={manage} />)}</ul>}
      </section>

      <section>
        <SectionHeader title="آخر المشاوير" count={past.length} />
        {past.length === 0 ? <p className="card p-6 text-center text-muted">لا مشاوير بعد.</p> : <ul className="card divide-y divide-sand">{past.map(rideRow)}</ul>}
      </section>

      {manage && (
        <section className="card p-5">
          <SectionHeader title="تسعير المشاوير" />
          <p className="mb-3 text-sm text-muted">
            الأجرة ثابتة يراها الراكب قبل الطلب: فتح العداد + (الكيلومترات × سعر الكم) + (الدقائق × سعر الدقيقة)، ولا تقل عن الحد الأدنى. تدخل العمولات والاشتراكات إيراداً في <Link className="text-gold-deep underline" href="/admin/wallet">محافظ داري</Link>.
          </p>
          <RideSettingsForm settings={settings} />
        </section>
      )}
    </div>
  );
}
