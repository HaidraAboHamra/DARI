import { COURIER_CASH_MODE_LABEL, type CourierHome } from '@dari/contracts';
import { DELIVERY_TYPE_LABEL, money, number } from '@dari/contracts/i18n';
import { useEffect, useRef } from 'react';
import { Empty, ErrorText, Section } from '@/components/ui';
import { api } from '@/lib/api';
import { ring } from '@/lib/ring';
import { useAction } from '@/lib/use-action';
import { DutyPanel } from './duty-panel';
import { OfferCard } from './offer-card';
import { TaskCard } from './task-card';
import { useDuty } from './use-duty';

/** The courier's shift on one screen: on or off, what is offered, and what he carries. */
export function CourierDesk({ home, onHome, reload }: { home: CourierHome; onHome(home: CourierHome): void; reload(): void }) {
  const c = home.courier?.status === 'approved' ? home.courier : null;
  const online = c?.online ?? false;
  const { busy, error, run } = useAction();
  const { gps, start } = useDuty('/courier/ping', online || home.tasks.length > 0, (now) => void (now !== online && reload()));

  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = home.offers.find((o) => !heard.current.has(o.id));
    home.offers.forEach((o) => heard.current.add(o.id));
    if (fresh) void ring(`توصيلة جديدة: أجرتك ${money(fresh.earn)}`, `${DELIVERY_TYPE_LABEL[fresh.type]} من ${fresh.pickup.text}`, '/courier');
  }, [home.offers]);

  const act = (path: string, body: object = {}) => void run(async () => onHome(await api.post<CourierHome>(path, body)));
  const answer = (id: string, take: boolean) =>
    void run(async () => {
      try {
        onHome(await api.post<CourierHome>(`/courier/offers/${id}/${take ? 'accept' : 'decline'}`, {}));
      } catch (err) {
        // It went to someone else or its time ended: take it off the screen.
        reload();
        throw err;
      }
    });

  return (
    <>
      {c && (
        <DutyPanel
          online={online}
          gps={gps}
          hint={online ? 'أبقِ التطبيق مفتوحاً على الشاشة: تصلك أقرب التوصيلات هنا.' : 'ابدأ لتصلك التوصيلات القريبة منك.'}
          busy={busy}
          onStart={() => void start()}
          onStop={() => act('/courier/online', { online: false })}
          stats={[['توصيلات اليوم', number(c.today.trips)], ['أجور اليوم', money(c.today.earned)], [c.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(c.balance))]]}
        >
          طلبات المحلات: {COURIER_CASH_MODE_LABEL[c.cashMode]}
          {c.cashMode === 'carry_cash' ? ` · تحمل حتى ${money(c.cashLimit)}` : ''}
          {c.rating !== null ? ` · تقييمك ${number(c.rating)} من 5` : ''}
        </DutyPanel>
      )}

      <ErrorText message={error} />
      {home.offers.map((o) => <OfferCard key={o.id} offer={o} busy={busy} onAnswer={(take) => answer(o.id, take)} onEnd={reload} />)}

      {home.tasks.length > 0 ? (
        <Section title={`معك الآن (${number(home.tasks.length)})`}>
          {home.tasks.map((t) => <TaskCard key={t.id} task={t} onChange={onHome} />)}
        </Section>
      ) : (
        online && home.offers.length === 0 && <Empty title="لا توصيلات لك الآن" hint="سيرنّ هاتفك عند أول توصيلة قريبة." />
      )}
    </>
  );
}
