import { type DriverHome, type DriverProfile, isRideActive, type Ride } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { useEffect, useRef, useState } from 'react';
import { DutyPanel } from '@/components/delivery/duty-panel';
import { useDuty } from '@/components/delivery/use-duty';
import { StarPicker } from '@/components/rating';
import { Card, Empty, ErrorText, T } from '@/components/ui';
import { api } from '@/lib/api';
import { ring } from '@/lib/ring';
import { useAction } from '@/lib/use-action';
import { CurrentRide } from './current-ride';
import { RideOfferCard } from './offer-card';

/** The driver's shift on one screen: on or off, riders nearby, and the trip in hand. */
export function DriverDesk({ home, driver: d, onHome, reload }: { home: DriverHome; driver: DriverProfile; onHome(home: DriverHome): void; reload(): void }) {
  const ride = d.activeRide;
  const [ended, setEnded] = useState<Ride | null>(null);
  const { busy, error, run } = useAction();
  const { gps, start } = useDuty('/driver/ping', d.online || ride !== null, (now) => void (now !== d.online && reload()));

  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = home.offers.find((o) => !heard.current.has(o.id));
    home.offers.forEach((o) => heard.current.add(o.id));
    if (fresh) void ring(`مشوار قريب: ${money(fresh.fare)}`, `من ${fresh.pickup.text} إلى ${fresh.dropoff.text}`, '/drive');
  }, [home.offers]);

  // Another driver may have been first: whatever the answer, ask what is offered now.
  const answer = (id: string, take: boolean) => void run(() => api.post(`/driver/rides/${id}/${take ? 'accept' : 'decline'}`, {}).finally(reload));
  const moved = (r: Ride | null) => {
    if (r?.status === 'completed') setEnded(r);
    else if (r && isRideActive(r.status)) setEnded(null);
    reload();
  };
  const rate = (stars: number) =>
    void run(async () => {
      await api.post(`/rides/${ended!.id}/rate`, { stars });
      setEnded(null);
    });

  return (
    <>
      <DutyPanel
        online={d.online}
        gps={gps}
        hint={d.online ? 'أبقِ التطبيق مفتوحاً على الشاشة: تصلك أقرب المشاوير هنا.' : 'ابدأ لتصلك المشاوير القريبة منك.'}
        busy={busy}
        onStart={() => void start()}
        onStop={() => void run(async () => onHome(await api.post<DriverHome>('/driver/offline', {})))}
        stats={[['مشاوير اليوم', number(d.today.trips)], ['أجور اليوم', money(d.today.fares)], [d.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(d.balance))]]}
      >
        {d.plan ? 'أنت مشترك: عمولة أقل، ويصلك المشوار قبل غيرك' : 'تُحسم عمولة داري من محفظتك عند قبول المشوار'}
        {d.rating !== null && ` · تقييمك ${number(d.rating)} من ٥`}
      </DutyPanel>

      <ErrorText message={error} />
      {ended && !ride && (
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <T variant="label" style={{ fontSize: 18 }}>{ended.payment === 'cash' ? `قبضت ${money(ended.fare)}` : `أُضيفت ${money(ended.fare)} إلى محفظتك`}</T>
          <T variant="muted">كيف كان الراكب؟</T>
          <StarPicker value={0} onChange={rate} />
        </Card>
      )}
      {ride ? <CurrentRide key={ride.id} ride={ride} onChange={moved} /> : home.offers.map((o) => <RideOfferCard key={o.id} offer={o} busy={busy} onAnswer={(take) => answer(o.id, take)} />)}
      {d.online && !ride && !ended && home.offers.length === 0 && <Empty title="لا مشاوير قريبة الآن" hint="سيرنّ هاتفك عند أول مشوار قريب." />}
    </>
  );
}
