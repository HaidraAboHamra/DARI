'use client';

import { COURIER_CASH_MODE_LABEL, type CourierHome } from '@dari/contracts';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { answerOffer, goOffline } from '@/actions/deliveries';
import { EmptyState, FormError, SectionHeader } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';
import { useLive } from '@/lib/use-live';
import { DutyPanel } from './duty-panel';
import { OfferCard } from './offer-card';
import { TaskCard } from './task-card';
import { useDuty } from './use-duty';

const POLL_MS = 8_000;

/** The courier's shift on one screen: on or off, what is offered, and what he carries. */
export function CourierDesk({ initial }: { initial: CourierHome }) {
  const { data: home, set, reload } = useLive(initial, '/api/courier', () => POLL_MS, (e) => !!e.type?.startsWith('delivery.') && e.type !== 'delivery.message');
  const c = home.courier?.status === 'approved' ? home.courier : null;
  const online = c?.online ?? false;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { gps, start: goOnline, ring } = useDuty('/api/courier', online || home.tasks.length > 0, (now) => void (now !== online && reload()));

  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = home.offers.filter((o) => !heard.current.has(o.id));
    fresh.forEach((o) => heard.current.add(o.id));
    if (fresh.length) ring();
  }, [home.offers, ring]);

  const answer = (id: string, take: boolean) =>
    start(async () => {
      const out = await answerOffer(id, take);
      setError(out.error ?? null);
      if (out.data) set(out.data);
      else await reload();
    });
  const stop = () =>
    start(async () => {
      const out = await goOffline();
      setError(out.error ?? null);
      if (out.data) set(out.data);
    });
  const ended = useCallback(() => void reload(), [reload]);

  return (
    <div className="flex flex-col gap-6">
      {c && (
        <DutyPanel
          online={online}
          gps={gps}
          hint={online ? 'أبقِ الصفحة مفتوحة: تصلك أقرب التوصيلات هنا.' : 'ابدأ لتصلك التوصيلات القريبة منك.'}
          pending={pending}
          onStart={goOnline}
          onStop={stop}
          stats={[['توصيلات اليوم', number(c.today.trips)], ['أجور اليوم', money(c.today.earned)], [c.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(c.balance))]]}
        >
          طلبات المحلات: {COURIER_CASH_MODE_LABEL[c.cashMode]}
          {c.cashMode === 'carry_cash' && ` · تحمل حتى ${money(c.cashLimit)}`}
          {c.rating !== null && ` · تقييمك ${number(c.rating)} من ٥`}
        </DutyPanel>
      )}

      <FormError message={error} />
      {home.offers.map((o) => <OfferCard key={o.id} offer={o} pending={pending} onAnswer={(take) => answer(o.id, take)} onEnd={ended} />)}

      {home.tasks.length > 0 ? (
        <section>
          <SectionHeader title="معك الآن" count={home.tasks.length} />
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">{home.tasks.map((t) => <TaskCard key={t.id} task={t} onChange={set} />)}</ul>
        </section>
      ) : (
        online && home.offers.length === 0 && <EmptyState title="لا توصيلات لك الآن" hint="سيرنّ هاتفك عند أول توصيلة قريبة." />
      )}
    </div>
  );
}
