'use client';

import { type EventSeating, layoutSeats, seatGroup, seatLabels, seatPrice } from '@dari/contracts';
import { useMemo, useState, useTransition } from 'react';
import { buySeats } from '@/actions/events';
import { PlanCanvas } from '@/components/seating/plan-canvas';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/primitives';
import { money } from '@/lib/format';

const MAX = 20;

/** Pick seats on the plan; whole tables are picked together. */
export function SeatPicker({ seating }: { seating: EventSeating }) {
  const { layout, kind, basePrice } = seating;
  const seats = useMemo(() => new Map(layoutSeats(layout).map((s) => [s.key, s])), [layout]);
  const labels = useMemo(() => seatLabels(layout, kind), [layout, kind]);
  const [taken, setTaken] = useState(() => new Set(seating.taken.map((t) => t.key)));
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = (key: string) => {
    setError(null);
    const group = seatGroup(layout, key);
    setPicked((p) => {
      if (p.includes(key)) return p.filter((k) => !group.includes(k));
      if (group.some((k) => taken.has(k))) return p;
      const next = [...new Set([...p, ...group])];
      if (next.length > MAX) {
        setError(`الحد الأقصى ${MAX} مقعداً في الحجز الواحد`);
        return p;
      }
      return next;
    });
  };

  const total = picked.reduce((s, k) => s + seatPrice(layout, seats.get(k)!, basePrice), 0);
  const prices = layout.zones.map((z) => ({ ...z, price: z.price ?? basePrice }));

  const buy = () =>
    start(async () => {
      const r = await buySeats(seating.eventId, picked);
      if (r.error) {
        setError(r.error);
        if (r.taken?.length) {
          setTaken((t) => new Set([...t, ...r.taken!]));
          setPicked((p) => p.filter((k) => !r.taken!.includes(k)));
        }
      }
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="card overflow-x-auto p-2">
        <PlanCanvas
          layout={layout}
          kind={kind}
          onSeat={toggle}
          seatLook={(key) => {
            if (picked.includes(key)) return { fill: '#C9A24B', ring: true, title: `${labels.get(key)} · اخترته` };
            if (taken.has(key)) return { fill: '#9C9A94', disabled: true, title: `${labels.get(key)} · محجوز` };
            return undefined;
          }}
        />
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        {prices.map((z) => (
          <span key={z.id} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: z.color }} />{z.name} · {z.price ? money(z.price) : 'مجاني'}</span>
        ))}
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[#9C9A94] opacity-40" />محجوز</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-gold ring-2 ring-gold ring-offset-1" />اختيارك</span>
      </div>
      <div className="card flex flex-col gap-3 p-4">
        {picked.length ? (
          <p className="text-sm"><span className="text-muted">مقاعدك: </span>{picked.map((k) => labels.get(k)).join('، ')}</p>
        ) : (
          <p className="text-sm text-muted">اضغط على المقاعد الشاغرة لاختيارها. الطاولات المميزة تُحجز كاملة.</p>
        )}
        <p className="flex justify-between text-sm"><span className="text-muted">الإجمالي</span><strong className="tabular-nums">{total ? money(total) : picked.length ? 'مجاني' : '—'}</strong></p>
        <FormError message={error} />
        <Button size="lg" disabled={!picked.length || pending} onClick={buy}>{pending ? 'جارٍ الحجز…' : picked.length ? `احجز ${picked.length} ${picked.length === 1 ? 'مقعد' : 'مقاعد'}` : 'اختر مقاعدك'}</Button>
        <p className="text-center text-xs text-muted">تصلك تذكرة رقمية برمز QR عليها أرقام مقاعدك.</p>
      </div>
    </div>
  );
}
