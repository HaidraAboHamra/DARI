'use client';

import {
  defaultChoices,
  DINING_COURSE_LABEL,
  DINING_COURSES,
  DINING_ITEM_STATUS_LABEL,
  DINING_REQUEST_LABEL,
  type DiningCourse,
  type DiningItem,
  type DiningItemStatus,
  type DiningTab,
  optionsLabel,
  POS_PAYMENT_LABEL,
  type PosRegister,
  priceLine,
  type Product,
  tableTitle,
} from '@dari/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { addItems, cancelTab, clearRequest, fireCourse, moveTab, type Result, serveItems, settleTab, voidItem } from '@/actions/dining';
import { Button } from '@/components/ui/button';
import { LiraInput } from '@/components/ui/lira-input';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

interface Draft {
  key: string;
  product: Product;
  qty: number;
  choices: string[];
  note: string;
  course: DiningCourse;
}

const STATUS_TONE: Record<DiningItemStatus, string> = {
  held: 'bg-sand text-muted',
  fired: 'bg-gold/20 text-gold-deep',
  ready: 'bg-success/15 text-success',
  served: 'bg-navy/10 text-navy',
  void: 'bg-danger/10 text-danger line-through',
};

/** The waiter's check: order in courses, send to the kitchen, serve what is ready, settle at the register. */
export function TabView({ businessId, initial, menu, freeTables, registers }: { businessId: string; initial: DiningTab; menu: Product[]; freeTables: { id: string; label: string }[]; registers: PosRegister[] | null }) {
  const router = useRouter();
  const [tab, setTab] = useState(initial);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [course, setCourse] = useState<DiningCourse>(initial.currentCourse);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = tab.status === 'open';
  // Live updates (kitchen bumps, guest orders) re-render the page with a fresh check.
  useEffect(() => setTab(initial), [initial]);

  const act = (work: () => Promise<Result<DiningTab>>, after?: () => void) =>
    start(async () => {
      const r = await work();
      if (r.data) {
        setTab(r.data);
        setError(null);
        after?.();
        router.refresh();
      } else setError(r.error ?? 'تعذّر');
    });

  const sections = useMemo(() => [...new Set(menu.map((p) => p.section).filter((s): s is string => !!s))], [menu]);
  const shown = menu.filter((p) => p.isAvailable && (!section || p.section === section) && (!query.trim() || p.name.includes(query.trim())));
  const byCourse = DINING_COURSES.map((c) => ({ course: c, items: tab.items.filter((i) => i.course === c) })).filter((g) => g.items.length);
  const ready = tab.items.filter((i) => i.status === 'ready');
  const heldCourses = DINING_COURSES.filter((c) => c > 1 && tab.items.some((i) => i.course === c && i.status === 'held')) as (2 | 3)[];
  const draftTotal = drafts.reduce((s, d) => {
    const p = priceLine(d.product.price, d.product.options, d.choices);
    return s + (p.ok ? p.unitPrice : d.product.price) * d.qty;
  }, 0);

  const add = (p: Product) => {
    setDrafts((ds) => {
      const same = ds.find((d) => d.product.id === p.id && d.course === course && !d.note && !p.options.length);
      if (same) return ds.map((d) => (d === same ? { ...d, qty: d.qty + 1 } : d));
      return [...ds, { key: `${p.id}-${Date.now()}`, product: p, qty: 1, choices: defaultChoices(p.options), note: '', course }];
    });
  };
  const send = () =>
    act(
      () => addItems(businessId, tab.id, { items: drafts.map((d) => ({ productId: d.product.id, qty: d.qty, choices: d.choices, note: d.note.trim() || undefined, course: d.course })) }),
      () => setDrafts([]),
    );
  const drop = (item: DiningItem) => {
    const reason = item.status === 'held' ? undefined : (window.prompt(`سبب إلغاء «${item.name}» (وصل للمطبخ):`) ?? '').trim();
    if (reason === '') return;
    act(() => voidItem(businessId, tab.id, item.id, reason));
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-3xl font-bold text-navy">{tableTitle(tab.tableLabel)}</h2>
        <span className="text-sm text-muted">{number(tab.guests)} أشخاص{tab.waiterName ? ` · ${tab.waiterName}` : ''}</span>
        {tab.status !== 'open' && <span className="rounded-full bg-navy px-3 py-1 text-xs font-semibold text-champagne">{tab.status === 'closed' ? `سُدِّد${tab.saleNumber ? ` · فاتورة ${tab.saleNumber}` : ''}` : 'أُلغي'}</span>}
        {tab.request && (
          <span className="flex items-center gap-2 rounded-full bg-danger/10 px-3 py-1 text-sm font-semibold text-danger">
            {DINING_REQUEST_LABEL[tab.request]}
            <button type="button" className="underline" onClick={() => act(() => clearRequest(businessId, tab.id))}>تم</button>
          </span>
        )}
        <span className="ms-auto font-display text-2xl font-bold text-navy">{money(tab.total)}</span>
      </header>
      <FormError message={error} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* The check */}
        <section className="flex flex-col gap-4">
          {!byCourse.length && <p className="card p-4 text-sm text-muted">الحساب فارغ. اختر الأطباق من المنيو.</p>}
          {byCourse.map((g) => (
            <div key={g.course} className="card flex flex-col gap-2 p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-navy">{DINING_COURSE_LABEL[g.course]}</h3>
                {open && heldCourses.includes(g.course as 2 | 3) && (
                  <Button size="sm" variant="night" disabled={pending} onClick={() => act(() => fireCourse(businessId, tab.id, g.course as 2 | 3))}>أرسل للمطبخ الآن</Button>
                )}
              </div>
              <ul className="flex flex-col divide-y divide-sand">
                {g.items.map((i) => (
                  <li key={i.id} className="flex items-start gap-3 py-2">
                    <span className="font-semibold">{number(i.qty)}×</span>
                    <div className="min-w-0 flex-1">
                      <p className={i.status === 'void' ? 'text-muted line-through' : 'text-navy'}>{i.name}</p>
                      {i.options.length > 0 && <p className="text-xs text-muted">{optionsLabel(i.options)}</p>}
                      {i.note && <p className="text-xs text-gold-deep">«{i.note}»</p>}
                      {i.voidReason && <p className="text-xs text-danger">{i.voidReason}</p>}
                      {i.source === 'guest' && <p className="text-xs text-muted">من QR الطاولة</p>}
                    </div>
                    <span className="text-sm">{money(i.unitPrice * i.qty)}</span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[i.status]}`}>{DINING_ITEM_STATUS_LABEL[i.status]}</span>
                    {open && i.status !== 'void' && i.status !== 'served' && (
                      <button type="button" className="grid size-9 place-items-center rounded-full text-lg text-danger hover:bg-danger/10" aria-label={`إلغاء ${i.name}`} onClick={() => drop(i)}>×</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {open && ready.length > 0 && (
            <Button disabled={pending} onClick={() => act(() => serveItems(businessId, tab.id, ready.map((i) => i.id)))}>قُدِّم كل الجاهز ({number(ready.length)})</Button>
          )}
        </section>

        {/* The menu */}
        {open && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {DINING_COURSES.map((c) => (
                <button key={c} type="button" onClick={() => setCourse(c)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${course === c ? 'border-navy bg-navy text-champagne' : 'border-sand bg-white text-navy'}`}>
                  {DINING_COURSE_LABEL[c]}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{course <= tab.currentCourse ? 'يصل للمطبخ فور الإرسال.' : 'يُحفظ في الحساب وينتظر حتى تضغط «أرسل للمطبخ الآن».'}</p>
            <Input placeholder="ابحث في المنيو…" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              <button type="button" onClick={() => setSection(null)} className={`shrink-0 rounded-full px-4 py-2 text-sm ${!section ? 'bg-gold text-navy' : 'bg-sand/60'}`}>الكل</button>
              {sections.map((s) => (
                <button key={s} type="button" onClick={() => setSection(s)} className={`shrink-0 rounded-full px-4 py-2 text-sm ${section === s ? 'bg-gold text-navy' : 'bg-sand/60'}`}>{s}</button>
              ))}
            </div>
            <div className="grid max-h-[420px] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
              {shown.map((p) => (
                <button key={p.id} type="button" onClick={() => add(p)} className="card flex flex-col items-start gap-0.5 p-3 text-start hover:border-gold">
                  <span className="text-sm font-semibold text-navy">{p.name}</span>
                  <span className="text-xs text-muted">{money(p.price)}</span>
                </button>
              ))}
            </div>

            {drafts.length > 0 && (
              <div className="card flex flex-col gap-3 border-gold p-4">
                <h3 className="font-semibold text-navy">طلب جديد</h3>
                {drafts.map((d) => (
                  <div key={d.key} className="flex flex-col gap-2 border-b border-sand pb-2">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 text-sm font-semibold">{d.product.name} <span className="text-xs text-muted">· {DINING_COURSE_LABEL[d.course]}</span></span>
                      <button type="button" aria-label="إنقاص" className="h-8 w-8 rounded-full border border-sand" onClick={() => setDrafts(drafts.flatMap((x) => (x === d ? (d.qty > 1 ? [{ ...d, qty: d.qty - 1 }] : []) : [x])))}>−</button>
                      <span className="w-6 text-center">{number(d.qty)}</span>
                      <button type="button" aria-label="زيادة" className="h-8 w-8 rounded-full border border-sand" onClick={() => setDrafts(drafts.map((x) => (x === d ? { ...d, qty: Math.min(50, d.qty + 1) } : x)))}>+</button>
                    </div>
                    {d.product.options.map((g) => (
                      <div key={g.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-muted">{g.name}:</span>
                        {g.choices.map((c) => {
                          const on = d.choices.includes(c.id);
                          const toggle = () => {
                            const others = g.max === 1 ? d.choices.filter((x) => !g.choices.some((y) => y.id === x)) : d.choices.filter((x) => x !== c.id);
                            setDrafts(drafts.map((x) => (x === d ? { ...d, choices: on && g.max !== 1 ? others : on ? d.choices : [...others, c.id] } : x)));
                          };
                          return (
                            <button key={c.id} type="button" onClick={toggle} className={`rounded-full border px-2 py-0.5 ${on ? 'border-gold bg-gold/20' : 'border-sand'}`}>
                              {c.name}{c.price ? ` +${money(c.price)}` : ''}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                    <Input aria-label="ملاحظة للمطبخ" placeholder="ملاحظة للمطبخ (بدون بصل…)" value={d.note} maxLength={200} onChange={(e) => setDrafts(drafts.map((x) => (x === d ? { ...d, note: e.target.value } : x)))} />
                  </div>
                ))}
                <Button disabled={pending} onClick={send}>{pending ? 'جارٍ الإرسال…' : `أرسل الطلب · ${money(draftTotal)}`}</Button>
              </div>
            )}
          </section>
        )}
      </div>

      {open && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {registers ? <Settle businessId={businessId} tab={tab} registers={registers} onDone={(t) => setTab(t)} /> : <p className="card p-4 text-sm text-muted">الحساب يُسدَّد عند الكاشير.</p>}
          <div className="card flex flex-col gap-3 p-4">
            <h3 className="font-semibold text-navy">الطاولة</h3>
            {freeTables.length > 0 && (
              <Field label="نقل الحساب إلى طاولة فارغة">
                <Select defaultValue="" onChange={(e) => e.target.value && act(() => moveTab(businessId, tab.id, e.target.value))}>
                  <option value="">— اختر —</option>
                  {freeTables.map((t) => <option key={t.id} value={t.id}>{tableTitle(t.label)}</option>)}
                </Select>
              </Field>
            )}
            <Button variant="danger" size="sm" disabled={pending} onClick={() => window.confirm('إلغاء الحساب كله؟') && act(() => cancelTab(businessId, tab.id), () => router.push(`/merchant/${businessId}/dining`))}>إلغاء الحساب</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Settle({ businessId, tab, registers, onDone }: { businessId: string; tab: DiningTab; registers: PosRegister[]; onDone: (t: DiningTab) => void }) {
  const live = registers.filter((r) => r.openShift);
  const [registerId, setRegisterId] = useState(live[0]?.id ?? '');
  const [discount, setDiscount] = useState(0);
  const [method, setMethod] = useState<'cash' | 'bank'>('cash');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const due = Math.max(0, tab.total - discount);
  const held = tab.items.some((i) => i.status === 'held');
  return (
    <div className="card flex flex-col gap-3 p-4">
      <h3 className="font-semibold text-navy">تسديد الحساب</h3>
      {!live.length ? (
        <p className="text-sm text-muted">لا وردية مفتوحة على أي كاشير. افتح وردية من تطبيق الكاشير ثم عد إلى هنا.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="الكاشير">
              <Select value={registerId} onChange={(e) => setRegisterId(e.target.value)}>
                {live.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </Field>
            <Field label="خصم (ل.س)">
              <LiraInput value={discount} onChange={(v) => setDiscount(Math.max(0, v ?? 0))} />
            </Field>
            <Field label="الدفع">
              <Select value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'bank')}>
                <option value="cash">{POS_PAYMENT_LABEL.cash}</option>
                <option value="bank">{POS_PAYMENT_LABEL.bank}</option>
              </Select>
            </Field>
          </div>
          {held && <p className="text-sm text-danger">في الحساب أطباق لم تُرسل للمطبخ؛ أرسلها أو احذفها أولاً.</p>}
          <Button
            disabled={pending || !due || held || !registerId}
            onClick={() =>
              start(async () => {
                const r = await settleTab(businessId, tab.id, { registerId, discount, payments: [{ method, currency: 'SYP', amount: due }] });
                if (r.data) onDone(r.data);
                else setError(r.error ?? 'تعذّر');
              })
            }
          >
            {pending ? 'جارٍ التسديد…' : `سدِّد ${money(due)}`}
          </Button>
          <FormError message={error} />
        </>
      )}
    </div>
  );
}
