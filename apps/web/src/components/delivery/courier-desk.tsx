'use client';

import { COURIER_CASH_MODE_LABEL, type CourierHome } from '@dari/contracts';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { answerOffer, goOffline } from '@/actions/deliveries';
import { Button } from '@/components/ui/button';
import { EmptyState, FormError, SectionHeader } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';
import { useLive } from '@/lib/use-live';
import { OfferCard } from './offer-card';
import { TaskCard } from './task-card';
import { type Gps, useDuty } from './use-duty';

const POLL_MS = 8_000;
const GPS_HELP: Partial<Record<Gps, string>> = {
  asking: 'نحدد موقعك…',
  denied: 'الموقع مغلق لهذا الموقع. اسمح به من إعدادات المتصفح ثم أعد المحاولة: بلا موقعك لا نعرف الأقرب.',
  failed: 'تعذّر تحديد موقعك. تأكد من تشغيل الموقع في الهاتف ثم أعد المحاولة.',
};

/** The courier's shift on one screen: on or off, what is offered, and what he carries. */
export function CourierDesk({ initial }: { initial: CourierHome }) {
  const { data: home, set, reload } = useLive(initial, '/api/courier', () => POLL_MS, (e) => !!e.type?.startsWith('delivery.') && e.type !== 'delivery.message');
  const c = home.courier?.status === 'approved' ? home.courier : null;
  const online = c?.online ?? false;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { gps, start: goOnline, ring } = useDuty(online || home.tasks.length > 0, (now) => void (now !== online && reload()));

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
        <section className={`flex flex-col gap-4 rounded-[2rem] p-5 ${online ? 'night text-ivory' : 'card'}`}>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className={`text-xl font-bold ${online ? '' : 'text-navy'}`}>{online ? 'أنت متصل' : 'أنت خارج الدوام'}</p>
              <p className={`text-sm ${online ? 'text-ivory/80' : 'text-muted'}`}>{online ? 'أبقِ الصفحة مفتوحة: تصلك أقرب التوصيلات هنا.' : 'ابدأ لتصلك التوصيلات القريبة منك.'}</p>
            </div>
            {online ? (
              <Button type="button" variant="secondary" className="shrink-0 whitespace-nowrap !border-champagne/60 !text-champagne" disabled={pending} onClick={stop}>إنهاء الدوام</Button>
            ) : (
              <Button type="button" size="lg" disabled={gps === 'asking'} onClick={goOnline}>ابدأ الدوام</Button>
            )}
          </div>
          {GPS_HELP[gps] && <p role="status" className={`text-sm ${online ? 'text-champagne' : 'text-danger'}`}>{GPS_HELP[gps]}</p>}
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ['توصيلات اليوم', number(c.today.trips)],
              ['أجور اليوم', money(c.today.earned)],
              [c.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(c.balance))],
            ].map(([label, value]) => (
              <div key={label} className={`rounded-2xl px-1 py-3 ${online ? 'bg-white/10' : 'bg-ivory'}`}>
                <dt className={`text-xs ${online ? 'text-ivory/80' : 'text-muted'}`}>{label}</dt>
                <dd className={`font-bold tabular-nums ${online ? '' : 'text-navy'}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className={`text-xs ${online ? 'text-ivory/70' : 'text-muted'}`}>
            طلبات المحلات: {COURIER_CASH_MODE_LABEL[c.cashMode]}
            {c.cashMode === 'carry_cash' && ` · تحمل حتى ${money(c.cashLimit)}`}
            {c.rating !== null && ` · تقييمك ${number(c.rating)} من 5`}
          </p>
        </section>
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
