'use client';

import { type Ride, RIDE_DRIVER_NEXT, RIDE_DRIVER_STATUS_LABEL, RIDE_QUICK, type RideAdvanceInput, VEHICLE_LABEL } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { cancelMyRide, rideStep } from '@/actions/rides';
import { RideChat } from '@/components/delivery/chat';
import { Stop } from '@/components/delivery/stop';
import { Button } from '@/components/ui/button';
import { LiraInput } from '@/components/ui/lira-input';
import { Badge, Field, FormError, Input } from '@/components/ui/primitives';
import { money } from '@/lib/format';
import type { Outcome } from '@/lib/outcome';
import { SosButton } from './tracker';

/** The rider in the car, or on the way to them: where to go now, and the one button that moves the trip on. */
export function CurrentRide({ ride: r, onChange }: { ride: Ride; onChange(ride: Ride | null): void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState(false);
  const [pin, setPin] = useState('');
  const [change, setChange] = useState<number | null>(null);
  const next = RIDE_DRIVER_NEXT[r.status];
  const inside = r.status === 'in_progress';
  const run = (work: () => Promise<Outcome<Ride>>) =>
    start(async () => {
      const out = await work();
      setError(out.error ?? null);
      if (out.data) onChange(out.data);
    });
  const step = (status: RideAdvanceInput['status']) => rideStep(r.id, { status, ...(status === 'in_progress' && { pin }), ...(status === 'completed' && !!change && { change }) });

  return (
    <section className="card flex flex-col gap-4 p-5" aria-label="مشوارك الآن">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gold-deep">{VEHICLE_LABEL[r.vehicleType]}</p>
          <p className="text-xl font-bold text-navy">{RIDE_DRIVER_STATUS_LABEL[r.status]}</p>
        </div>
        <Badge tone="success">لك {money(r.fare - (r.commission ?? 0))}</Badge>
      </div>

      <Stop title="الراكب" name={r.rider?.name} place={r.pickup} phone={r.rider?.phone} done={inside}>
        {r.note && <p className="rounded-xl bg-champagne/30 px-3 py-2 text-sm">{r.note}</p>}
      </Stop>
      <Stop title="الوجهة" place={r.dropoff} done={false}>
        <p className="text-sm">{r.payment === 'cash' ? <>خذ منه <b className="text-lg text-navy">{money(r.fare)}</b> نقداً</> : 'الأجرة من محفظته: لا تأخذ منه شيئاً'}</p>
      </Stop>

      {r.status === 'arrived' && (
        <Field label="رمز البدء" hint="أربعة أرقام عند الراكب. اطلبها منه حين يركب.">
          <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="off" dir="ltr" className="text-center text-2xl tracking-[0.4em]" />
        </Field>
      )}
      {inside && r.payment === 'cash' && (
        <Field label="الباقي إلى محفظته (اختياري)" hint="ليس معك فراطة؟ اكتب الباقي فيُحوَّل من رصيدك إلى محفظته.">
          <LiraInput value={change} onChange={setChange} />
        </Field>
      )}

      <FormError message={error} />
      {next && <Button type="button" size="lg" disabled={pending || (r.status === 'arrived' && pin.length !== 4)} onClick={() => run(() => step(next.status))}>{next.label}</Button>}

      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="sm" aria-expanded={chat} onClick={() => setChat(!chat)}>مراسلة الراكب</Button>
        {!inside && (
          <Button type="button" variant="ghost" size="sm" className="!text-danger" disabled={pending} onClick={() => confirm('الاعتذار عن هذا المشوار؟ سنبحث عن سائق آخر.') && run(async () => cancelMyRide(r.id, 'اعتذر السائق'))}>أعتذر عنه</Button>
        )}
      </div>
      {chat && <RideChat rideId={r.id} quick={RIDE_QUICK.driver} />}
      <SosButton ride={r} onDone={() => onChange(null)} />
    </section>
  );
}
