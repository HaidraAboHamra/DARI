'use client';

import { DINING_ITEM_STATUS_LABEL, defaultChoices, type DiningRequest, priceLine, type Product, type TableMenu, tableTitle } from '@dari/contracts';
import { useMemo, useState, useTransition } from 'react';
import { guestOrder, guestRequest } from '@/actions/dining';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

interface Line { key: string; product: Product; qty: number; choices: string[]; note: string }

export function GuestTable({ code, initial, menu }: { code: string; initial: TableMenu; menu: Product[] }) {
  const [table, setTable] = useState(initial);
  const [basket, setBasket] = useState<Line[]>([]);
  const [section, setSection] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const sections = useMemo(() => [...new Set(menu.map((p) => p.section).filter((s): s is string => !!s))], [menu]);
  const shown = section ? menu.filter((p) => p.section === section) : menu;
  const total = basket.reduce((s, l) => {
    const p = priceLine(l.product.price, l.product.options, l.choices);
    return s + (p.ok ? p.unitPrice : l.product.price) * l.qty;
  }, 0);

  const add = (p: Product) =>
    setBasket((b) => {
      const same = !p.options.length && b.find((l) => l.product.id === p.id);
      return same ? b.map((l) => (l === same ? { ...l, qty: Math.min(20, l.qty + 1) } : l)) : [...b, { key: `${p.id}-${Date.now()}`, product: p, qty: 1, choices: defaultChoices(p.options), note: '' }];
    });
  const run = (work: () => ReturnType<typeof guestOrder>, ok: string | null, after?: () => void) =>
    start(async () => {
      const r = await work();
      if (r.data) {
        setTable(r.data);
        setError(null);
        after?.();
        if (ok) {
          setDone(ok);
          setTimeout(() => setDone(null), 5000);
        }
      } else setError(r.error ?? 'تعذّر، حاول مجدداً أو نادِ النادل.');
    });
  const call = (kind: DiningRequest) => run(() => guestRequest(code, kind), null);
  const order = () =>
    run(
      () => guestOrder(code, { items: basket.map((l) => ({ productId: l.product.id, qty: l.qty, choices: l.choices, note: l.note.trim() || undefined })) }),
      'وصل طلبك للمطبخ. بالهناء والشفاء!',
      () => setBasket([]),
    );

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-5 px-4 pt-6 pb-40">
      <header className="flex items-center gap-3">
        {table.business.logoUrl && <img src={table.business.logoUrl} alt="" className="h-12 w-12 rounded-xl object-cover" />}
        <div>
          <h1 className="font-display text-2xl font-bold text-navy">{table.business.name}</h1>
          <p className="text-sm text-muted">{tableTitle(table.table.label)}</p>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <Button variant="night" disabled={pending || table.request === 'waiter'} onClick={() => call('waiter')}>🙋 نادِ النادل</Button>
        <Button variant="secondary" disabled={pending || table.request === 'bill'} onClick={() => call('bill')}>🧾 اطلب الحساب</Button>
      </div>
      {table.request && <p className="rounded-xl bg-champagne/40 p-3 text-center text-sm font-semibold text-navy">{table.request === 'bill' ? '🧾 طلبت الحساب — سيحضره النادل' : '🙋 طلبت النادل — في الطريق إليك'}</p>}
      {done && <p role="status" className="rounded-xl bg-success/15 p-3 text-center text-sm font-semibold text-success">{done}</p>}
      <FormError message={error} />

      {table.ordered.length > 0 && (
        <section className="card flex flex-col gap-2 p-4">
          <h2 className="font-semibold text-navy">طلبات الطاولة</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {table.ordered.map((i, n) => (
              <li key={n} className="flex justify-between gap-2">
                <span>{number(i.qty)}× {i.name}</span>
                <span className="text-muted">{DINING_ITEM_STATUS_LABEL[i.status]}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-sand pt-2 text-end font-semibold">المجموع {money(table.total)}</p>
        </section>
      )}

      {!table.qrOrdering ? (
        <p className="card p-4 text-center text-sm text-muted">الطلب يتم عبر النادل في هذا المطعم. اضغط «نادِ النادل».</p>
      ) : (
        <section className="flex flex-col gap-3">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            <button type="button" onClick={() => setSection(null)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${!section ? 'bg-navy text-champagne' : 'bg-sand/60'}`}>الكل</button>
            {sections.map((s) => (
              <button key={s} type="button" onClick={() => setSection(s)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${section === s ? 'bg-navy text-champagne' : 'bg-sand/60'}`}>{s}</button>
            ))}
          </div>
          <ul className="flex flex-col gap-2">
            {shown.map((p) => {
              const inBasket = basket.filter((l) => l.product.id === p.id).reduce((s, l) => s + l.qty, 0);
              return (
                <li key={p.id} className="card flex items-center gap-3 p-3">
                  {p.imageUrl && <img src={p.imageUrl} alt="" className="h-16 w-16 rounded-xl object-cover" loading="lazy" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-navy">{p.name}</p>
                    {p.description && <p className="line-clamp-2 text-xs text-muted">{p.description}</p>}
                    <p className="text-sm">{money(p.price)}</p>
                  </div>
                  <Button size="sm" variant={inBasket ? 'primary' : 'secondary'} onClick={() => add(p)} aria-label={`أضف ${p.name}`}>
                    {inBasket ? `${number(inBasket)} +` : 'أضف'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {basket.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-sand bg-ivory/95 p-4 backdrop-blur">
          <div className="mx-auto flex max-w-lg flex-col gap-2">
            <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto">
              {basket.map((l) => (
                <li key={l.key} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 font-semibold">{l.product.name}</span>
                    <button type="button" aria-label="إنقاص" className="h-8 w-8 rounded-full border border-sand" onClick={() => setBasket(basket.flatMap((x) => (x === l ? (l.qty > 1 ? [{ ...l, qty: l.qty - 1 }] : []) : [x])))}>−</button>
                    <span className="w-5 text-center">{number(l.qty)}</span>
                    <button type="button" aria-label="زيادة" className="h-8 w-8 rounded-full border border-sand" onClick={() => setBasket(basket.map((x) => (x === l ? { ...l, qty: Math.min(20, l.qty + 1) } : x)))}>+</button>
                  </div>
                  {l.product.options.map((g) => (
                    <div key={g.id} className="flex flex-wrap gap-1.5 text-xs">
                      {g.choices.map((c) => {
                        const on = l.choices.includes(c.id);
                        const others = l.choices.filter((x) => !g.choices.some((y) => y.id === x));
                        const next = g.max === 1 ? [...others, c.id] : on ? l.choices.filter((x) => x !== c.id) : [...l.choices, c.id];
                        return (
                          <button key={c.id} type="button" onClick={() => setBasket(basket.map((x) => (x === l ? { ...l, choices: next } : x)))} className={`rounded-full border px-2 py-0.5 ${on ? 'border-gold bg-gold/20' : 'border-sand'}`}>
                            {c.name}{c.price ? ` +${money(c.price)}` : ''}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
            <Button size="lg" disabled={pending} onClick={order}>{pending ? 'جارٍ الإرسال…' : `أرسل الطلب للمطبخ · ${money(total)}`}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
