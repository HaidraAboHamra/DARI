'use client';

import { type DriverHome, type DriverProfile, isRideActive, type Ride } from '@dari/contracts';
import { useEffect, useRef, useState, useTransition } from 'react';
import { passRide, rateRide, stopDriving, takeRide } from '@/actions/rides';
import { DutyPanel } from '@/components/delivery/duty-panel';
import { StarPicker } from '@/components/delivery/follow';
import { useDuty } from '@/components/delivery/use-duty';
import { EmptyState, FormError } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';
import { useLive } from '@/lib/use-live';
import { CurrentRide } from './current-ride';
import { RideOfferCard } from './offer-card';

const POLL_MS = 6_000;

/** The driver's shift on one screen: on or off, riders nearby, and the trip in hand. */
export function DriverDesk({ initial, driver }: { initial: DriverHome; driver: DriverProfile }) {
  const { data: home, set, reload } = useLive(initial, '/api/driver', () => POLL_MS, (e) => !!e.type?.startsWith('ride.') && e.type !== 'ride.message');
  const d = home.driver ?? driver;
  const ride = d.activeRide;
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState<Ride | null>(null);
  const [pending, start] = useTransition();
  const { gps, start: goOnline, ring } = useDuty('/api/driver', d.online || ride !== null, (now) => void (now !== d.online && reload()));

  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = home.offers.filter((o) => !heard.current.has(o.id));
    fresh.forEach((o) => heard.current.add(o.id));
    if (fresh.length) ring();
  }, [home.offers, ring]);

  const answer = (id: string, take: boolean) =>
    start(async () => {
      const out = await (take ? takeRide(id) : passRide(id));
      setError(out.error ?? null);
      await reload();
    });
  const stop = () =>
    start(async () => {
      const out = await stopDriving();
      setError(out.error ?? null);
      if (out.data) set(out.data);
    });
  const moved = (r: Ride | null) => {
    if (r?.status === 'completed') setEnded(r);
    else if (r && isRideActive(r.status)) setEnded(null);
    void reload();
  };
  const rate = (stars: number) =>
    start(async () => {
      const out = await rateRide(ended!.id, stars);
      setError(out.error ?? null);
      setEnded(null);
    });

  return (
    <div className="flex flex-col gap-6">
      <DutyPanel
        online={d.online}
        gps={gps}
        hint={d.online ? 'أبقِ الصفحة مفتوحة: تصلك أقرب المشاوير هنا.' : 'ابدأ لتصلك المشاوير القريبة منك.'}
        pending={pending}
        onStart={goOnline}
        onStop={stop}
        stats={[['مشاوير اليوم', number(d.today.trips)], ['أجور اليوم', money(d.today.fares)], [d.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(d.balance))]]}
      >
        {d.plan ? 'أنت مشترك: عمولة أقل، ويصلك المشوار قبل غيرك' : 'تُحسم عمولة داري من محفظتك عند قبول المشوار'}
        {d.rating !== null && ` · تقييمك ${number(d.rating)} من 5`}
      </DutyPanel>

      <FormError message={error} />
      {ended && !ride && (
        <section className="card flex flex-col items-center gap-3 p-5 text-center">
          <h2 className="text-lg font-bold text-navy">{ended.payment === 'cash' ? `قبضت ${money(ended.fare)}` : `أُضيفت ${money(ended.fare)} إلى محفظتك`}</h2>
          <p className="text-sm text-muted">كيف كان الراكب؟</p>
          <StarPicker value={0} onChange={rate} />
        </section>
      )}
      {ride ? <CurrentRide key={ride.id} ride={ride} onChange={moved} /> : home.offers.map((o) => <RideOfferCard key={o.id} offer={o} pending={pending} onAnswer={(take) => answer(o.id, take)} />)}
      {d.online && !ride && !ended && home.offers.length === 0 && <EmptyState title="لا مشاوير قريبة الآن" hint="سيرنّ هاتفك عند أول مشوار قريب." />}
    </div>
  );
}
