import { COURIER_STATUS_LABEL, type CourierHome, type CourierStats, type DeliveryTask, type Page } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CourierDesk } from '@/components/delivery/courier-desk';
import { EmptyState, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { config } from '@/lib/config';
import { money, number, percent } from '@/lib/format';
import { requireUser } from '@/lib/guards';
import { DELIVERY_TYPE_LABEL } from '@/lib/labels';
import { ClaimButton } from './claim-button';
import { JoinForm } from './join-form';

export const metadata: Metadata = { title: 'المندوب' };

/** A courier's shift; the way in for whoever wants to become one; and a shop's own people on an errand. */
export default async function CourierPage() {
  await requireUser('/courier');
  const home = await api<CourierHome>('/courier');
  const status = home.courier?.status ?? null;
  const approved = status === 'approved';
  const [board, stats] = await Promise.all([
    approved && home.open > 0 ? apiOrNull<Page<DeliveryTask>>('/deliveries/board', { query: { city: config.city, limit: 20 } }) : null,
    approved ? apiOrNull<CourierStats>('/deliveries/stats', { query: { days: 7 } }) : null,
  ]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageHeader title={approved || home.tasks.length ? 'المندوب' : 'وصّل مع داري'} subtitle={approved || home.tasks.length ? undefined : 'اعمل في الوقت الذي يناسبك، وخذ أجرة كل توصيلة.'} />
      {(approved || home.tasks.length > 0) && <CourierDesk initial={home} />}

      {status === 'pending' && <EmptyState title="طلبك قيد المراجعة" hint="سيتصل بك فريق داري لتأكيد رقمك والاطلاع على أوراقك." />}
      {(status === 'rejected' || status === 'suspended') && <EmptyState title={`حسابك كمندوب ${COURIER_STATUS_LABEL[status]}`} hint={home.courier?.note ?? 'تواصل مع الدعم للتفاصيل.'} />}
      {(status === null || status === 'rejected') && home.tasks.length === 0 && <JoinForm again={status === 'rejected'} />}

      {!!board?.items.length && (
        <section>
          <SectionHeader title="متاحة للجميع" count={board.items.length} />
          <p className="mb-3 text-sm text-muted">لم يأخذها أحد قريب: من يسبق يوصلها.</p>
          <ul className="card divide-y divide-sand/70">
            {board.items.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-navy">{t.itemDescription ?? DELIVERY_TYPE_LABEL[t.type]}</p>
                  <p className="text-muted">{t.pickup.text} ← {t.dropoff.text}</p>
                  <p>أجرة التوصيل {money(t.fee)}</p>
                </div>
                <ClaimButton taskId={t.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {stats && stats.delivered + stats.failed > 0 && (
        <section>
          <SectionHeader title="آخر 7 أيام" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="أجورك" value={money(stats.earnings)} />
            <Stat label="توصيلات" value={number(stats.delivered)} />
            <Stat label="متوسط المدة" value={stats.averageMinutes === null ? '—' : `${number(stats.averageMinutes)} د`} />
            <Stat label="نسبة النجاح" value={stats.successRate === null ? '—' : percent(stats.successRate)} />
          </div>
        </section>
      )}
      <p className="text-sm text-muted">عندك سيارة؟ <Link href="/drive" className="inline-flex min-h-10 items-center font-semibold text-gold-deep underline">انقل الركاب مع داري</Link></p>
    </div>
  );
}
