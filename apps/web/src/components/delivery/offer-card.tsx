'use client';

import type { CourierOffer } from '@dari/contracts';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { clock, money, number } from '@/lib/format';
import { DELIVERY_TYPE_LABEL } from '@/lib/labels';

/** A delivery waiting for this courier's answer. Everything he needs to decide, and the seconds left. */
export function OfferCard({ offer: o, pending, onAnswer, onEnd }: { offer: CourierOffer; pending: boolean; onAnswer(take: boolean): void; onEnd(): void }) {
  const [until] = useState(() => Date.now() + o.secondsLeft * 1000);
  const [left, setLeft] = useState(o.secondsLeft);
  useEffect(() => {
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(timer);
        onEnd();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [until, onEnd]);

  return (
    <section className="card flex flex-col gap-3 border-2 border-gold p-5" aria-label="عرض توصيلة">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gold-deep">{DELIVERY_TYPE_LABEL[o.type]}</p>
          <p className="text-lg font-bold text-navy">{o.title}</p>
        </div>
        <span role="timer" aria-label={`بقي ${left} ثانية`} className="grid size-14 shrink-0 place-items-center rounded-full border-4 border-gold text-xl font-bold text-navy tabular-nums">{number(left)}</span>
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        <li><span className="text-muted">من </span>{o.pickup.text}</li>
        {o.pickupKm !== null && <li><span className="text-muted">يبعد عنك </span><b className="text-navy">{number(o.pickupKm)} كم</b></li>}
        <li><span className="text-muted">إلى </span>{o.dropoff.text}</li>
        {o.tripKm !== null && <li><span className="text-muted">الطريق </span><b className="text-navy">{number(o.tripKm)} كم</b></li>}
        {o.readyAt && Date.parse(o.readyAt) > until && <li className="text-muted">يجهز نحو {clock(o.readyAt)}</li>}
      </ol>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>أجرتك <b className="text-lg text-success">{money(o.earn)}</b></span>
        {o.payAtPickup > 0 && <span>تدفع للمحل <b>{money(o.payAtPickup)}</b></span>}
        {o.budget !== null && <span>تشتري حتى <b>{money(o.budget)}</b></span>}
        {o.payment === 'wallet' ? <span className="text-muted">مدفوع من المحفظة</span> : o.collect > 0 && <span>تقبض {o.budget !== null && 'ثمنها و'}<b>{money(o.collect)}</b></span>}
      </div>
      <div className="grid grid-cols-[2fr_1fr] gap-2">
        <Button type="button" size="lg" disabled={pending || left === 0} onClick={() => onAnswer(true)}>أقبل</Button>
        <Button type="button" size="lg" variant="secondary" disabled={pending || left === 0} onClick={() => onAnswer(false)}>أعتذر</Button>
      </div>
    </section>
  );
}
