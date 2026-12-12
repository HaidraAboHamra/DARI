'use client';

import { DINING_COURSE_LABEL, type KdsTicket, optionsLabel, tableTitle, ticketAge } from '@dari/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { bumpItems } from '@/actions/dining';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/primitives';
import { number } from '@/lib/format';

const TONE = { ok: 'border-sand', warn: 'border-gold', late: 'border-danger' } as const;
const HEAD = { ok: 'bg-navy text-champagne', warn: 'bg-gold text-navy', late: 'bg-danger text-white' } as const;
/** Live data arrives over the event stream; this is the safety net if the stream drops. */
const REFRESH_MS = 30_000;

export function KitchenView({ businessId, active, recent }: { businessId: string; active: KdsTicket[]; recent: KdsTicket[] }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const poll = setInterval(() => document.visibilityState === 'visible' && router.refresh(), REFRESH_MS);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [router]);

  const bump = (itemIds: string[], status: 'ready' | 'fired') =>
    start(async () => {
      const r = await bumpItems(businessId, itemIds, status);
      setError(r.error ?? null);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-6">
      <FormError message={error} />
      {!active.length && <p className="card p-8 text-center text-muted">لا طلبات قيد التحضير. 👨‍🍳</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
        {active.map((t) => {
          const age = ticketAge(t.firedAt, now);
          const open = t.items.filter((i) => i.status === 'fired');
          return (
            <article key={`${t.tabId}-${t.firedAt}`} className={`card flex flex-col overflow-hidden border-2 ${TONE[age.tone]}`} aria-label={`طلب ${t.tableLabel}`}>
              <header className={`flex items-center justify-between px-4 py-2 ${HEAD[age.tone]}`}>
                <span className="font-display text-xl font-bold">{tableTitle(t.tableLabel)}</span>
                <span className="text-sm font-semibold">{number(age.minutes)} د</span>
              </header>
              <p className="px-4 pt-2 text-xs text-muted">{DINING_COURSE_LABEL[t.course]}</p>
              <ul className="flex flex-1 flex-col divide-y divide-sand px-4">
                {t.items.map((i) => (
                  <li key={i.id} className="py-2">
                    <button type="button" disabled={pending} onClick={() => bump([i.id], i.status === 'fired' ? 'ready' : 'fired')} className={`flex min-h-10 w-full items-start gap-2 py-1.5 text-start ${i.status === 'ready' ? 'text-muted line-through' : ''}`}>
                      <span className="font-bold">{number(i.qty)}×</span>
                      <span className="flex-1">
                        <span className="font-semibold">{i.name}</span>
                        {i.options.length > 0 && <span className="block text-xs">{optionsLabel(i.options)}</span>}
                        {i.note && <span className="block text-sm font-semibold text-danger">«{i.note}»</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {open.length > 0 && (
                <div className="p-3">
                  <Button className="w-full" disabled={pending} onClick={() => bump(open.map((i) => i.id), 'ready')}>جاهز ✓</Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {recent.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-muted">جاهز مؤخراً (اضغط لإرجاعه للتحضير)</h3>
          <div className="flex flex-wrap gap-2">
            {recent.map((t) => (
              <button key={`${t.tabId}-${t.firedAt}`} type="button" disabled={pending} onClick={() => bump(t.items.map((i) => i.id), 'fired')} className="rounded-xl border border-sand bg-white px-3 py-2 text-sm">
                <span className="font-semibold">{tableTitle(t.tableLabel)}</span> · {t.items.map((i) => `${i.qty}× ${i.name}`).join('، ')}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
