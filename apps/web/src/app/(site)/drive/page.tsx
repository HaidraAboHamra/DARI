import { carName, DRIVER_STATUS_LABEL, type DriverHome, type Page, type Ride, RIDE_STATUS_LABEL, VEHICLE_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DriverDesk } from '@/components/rides/driver-desk';
import { DriverPlans } from '@/components/rides/driver-plans';
import { EmptyState, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { dayAndClock, money, timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';
import { JoinForm } from './join-form';

export const metadata: Metadata = { title: 'السائق' };

/** A driver's shift, and the way in for whoever wants to drive. */
export default async function DrivePage() {
  await requireUser('/drive');
  const home = await api<DriverHome>('/driver');
  const d = home.driver;
  const approved = d?.status === 'approved';
  const past = approved ? (await api<Page<Ride>>('/driver/rides', { query: { limit: 10 } })).items.filter((r) => r.completedAt || r.cancelledAt) : [];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title={approved ? 'السائق' : 'انقل الركاب مع داري'} subtitle={approved ? `${VEHICLE_LABEL[d.vehicle.type]}: ${carName(d.vehicle)}، اللوحة ${d.vehicle.plate}` : 'اعمل بسيارتك في الوقت الذي يناسبك. ترى الأجرة والوجهة قبل أن تقبل.'} />
      {approved && <DriverDesk initial={home} driver={d} />}
      {d?.status === 'pending' && <EmptyState title="طلبك قيد المراجعة" hint="سيتصل بك فريق داري ليرى رخصتك وأوراق السيارة." />}
      {(d?.status === 'rejected' || d?.status === 'suspended') && <EmptyState title={`حسابك كسائق ${DRIVER_STATUS_LABEL[d.status]}`} hint={d.note ?? 'تواصل مع الدعم للتفاصيل.'} />}
      {(!d || d.status === 'rejected') && <JoinForm again={!!d} />}

      {approved && home.plans.length > 0 && (
        <section>
          <SectionHeader title="اشتراك السائق" />
          {d.plan && d.planExpiresAt ? <p className="card p-4">أنت مشترك حتى <b className="text-navy">{dayAndClock(d.planExpiresAt)}</b>.</p> : <DriverPlans plans={home.plans} />}
        </section>
      )}
      {past.length > 0 && (
        <section>
          <SectionHeader title="آخر مشاويرك" />
          <ul className="card divide-y divide-sand/70">
            {past.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-navy">{r.pickup.text} ← {r.dropoff.text}</span>
                  <span className="text-muted">{timeAgo(r.createdAt)} · {RIDE_STATUS_LABEL[r.status]}</span>
                </span>
                <b className="shrink-0 text-navy">{money(r.fare)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-sm text-muted">تريد توصيل الطلبات أيضاً؟ <Link href="/courier" className="inline-flex min-h-10 items-center font-semibold text-gold-deep underline">وصّل مع داري</Link></p>
    </div>
  );
}
