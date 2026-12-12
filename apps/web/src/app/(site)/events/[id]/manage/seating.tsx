'use client';

import { type EventSeatingAdmin, type SeatHolder, SEAT_STATE_LABEL, seatGroup, seatLabels, type VenueLayout } from '@dari/contracts';
import { useMemo, useState, useTransition } from 'react';
import { assignSeats, setEventSeating } from '@/actions/seating';
import { PlanCanvas } from '@/components/seating/plan-canvas';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { number } from '@/lib/format';

/** Choose which plan the event uses, and whether buyers pick their own seats. */
export function SeatingSetup({ eventId, layouts, current, seatSelection }: { eventId: string; layouts: VenueLayout[]; current: boolean; seatSelection: boolean }) {
  const [layoutId, setLayoutId] = useState(layouts[0]?.id ?? '');
  const [choose, setChoose] = useState(current ? seatSelection : true);
  const [state, setState] = useState<{ ok?: boolean; error?: string | null; message?: string | null }>({});
  const [pending, start] = useTransition();
  if (!layouts.length) return <p className="text-sm text-muted">لا مخططات في مكتبة نشاطك بعد. ارسم واحداً من لوحة التاجر ← «المخططات والمقاعد».</p>;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label={current ? 'استبدال المخطط' : 'المخطط'}>
        <Select value={layoutId} onChange={(e) => setLayoutId(e.target.value)}>
          {layouts.map((l) => <option key={l.id} value={l.id}>{l.name} ({number(l.seats)} مقعد)</option>)}
        </Select>
      </Field>
      <label className="flex items-center gap-2 pb-3 text-sm">
        <input type="checkbox" checked={choose} onChange={(e) => setChoose(e.target.checked)} className="accent-gold" />
        الزبون يختار مقعده عند الشراء
      </label>
      <Button disabled={pending || !layoutId} onClick={() => start(async () => setState(await setEventSeating(eventId, layoutId, choose)))}>{current ? 'تحديث' : 'ربط المخطط'}</Button>
      {current && <Button variant="ghost" disabled={pending} onClick={() => start(async () => setState(await setEventSeating(eventId, null, false)))}>إزالة المخطط</Button>}
      {state.ok && <span className="pb-3 text-sm font-semibold text-success">{state.message}</span>}
      <div className="w-full"><FormError message={state.error} /></div>
    </div>
  );
}

const STATE_FILL: Record<SeatHolder['state'], string> = { sold: '#0B1424', assigned: '#286C4E', blocked: '#9C9A94' };

/** The organizer's live map: who sits where; select free seats to seat a guest or block them. */
export function GuestMap({ eventId, initial }: { eventId: string; initial: EventSeatingAdmin }) {
  const [seating, setSeating] = useState(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [guest, setGuest] = useState({ name: '', phone: '', note: '' });
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const labels = useMemo(() => seatLabels(seating.layout, seating.kind), [seating]);
  const holders = useMemo(() => new Map(seating.holders.map((h) => [h.key, h])), [seating.holders]);
  const focus = picked.length === 1 ? holders.get(picked[0]!) : undefined;

  const toggle = (key: string) => {
    setError(null);
    const group = holders.has(key) ? [key] : seatGroup(seating.layout, key);
    setPicked((p) => (p.includes(key) ? p.filter((k) => !group.includes(k)) : [...new Set([...p.filter((k) => !holders.has(k) || group.length === 1), ...group])]));
  };

  const act = (action: 'assign' | 'block' | 'free') =>
    start(async () => {
      const r = await assignSeats(eventId, {
        seats: picked,
        action,
        ...(action === 'assign' && { guestName: guest.name.trim(), guestPhone: guest.phone.trim() || undefined }),
        note: guest.note.trim() || undefined,
      });
      if (r.seating) {
        setSeating(r.seating);
        setPicked([]);
        setGuest({ name: '', phone: '', note: '' });
      } else setError(r.error ?? 'تعذّر');
    });

  const list = seating.holders
    .filter((h) => !query || `${h.guestName ?? ''} ${h.label} ${h.ticketCode ?? ''}`.includes(query.trim()))
    .sort((a, b) => a.label.localeCompare(b.label, 'ar', { numeric: true }));
  const t = seating.totals;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4 text-sm">
        <span>المقاعد {number(t.seats)}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: STATE_FILL.sold }} />مباعة {number(t.sold)}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: STATE_FILL.assigned }} />لضيوف {number(t.assigned)}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full" style={{ background: STATE_FILL.blocked }} />مغلقة {number(t.blocked)}</span>
        <span>شاغرة {number(t.free)}</span>
        <button type="button" onClick={() => window.print()} className="ms-auto text-gold-deep underline print:hidden">طباعة المخطط والقائمة</button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="card overflow-x-auto p-2">
          <PlanCanvas
            layout={seating.layout}
            kind={seating.kind}
            onSeat={toggle}
            seatLook={(key) => {
              const h = holders.get(key);
              const ring = picked.includes(key);
              if (h) return { fill: STATE_FILL[h.state], ring, title: `${labels.get(key)} · ${h.guestName ?? SEAT_STATE_LABEL[h.state]}` };
              return ring ? { fill: '#C9A24B', ring } : undefined;
            }}
          />
        </div>
        <aside className="flex flex-col gap-3 print:hidden">
          {!picked.length ? (
            <p className="card p-4 text-sm text-muted">اضغط على المقاعد لتحديدها: الشاغرة لتجلس عليها ضيفاً أو تغلقها، والمشغولة لترى صاحبها أو تحرّرها.</p>
          ) : (
            <section className="card flex flex-col gap-3 p-4">
              <p className="text-sm font-semibold text-navy">{picked.map((k) => labels.get(k)).join('، ')}</p>
              {focus && (
                <div className="rounded-2xl bg-ivory p-3 text-sm">
                  <p className="font-semibold">{focus.guestName ?? SEAT_STATE_LABEL[focus.state]}</p>
                  {focus.guestPhone && <p dir="ltr" className="text-right text-muted">{focus.guestPhone}</p>}
                  {focus.ticketCode && <p className="text-muted">تذكرة <span dir="ltr">{focus.ticketCode}</span>{focus.checkedIn ? ' · دخل' : ''}</p>}
                  {focus.note && <p className="text-muted">{focus.note}</p>}
                </div>
              )}
              {seating.canAssignGuests && (
                <>
                  <Field label="اسم الضيف أو العائلة"><Input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} maxLength={80} /></Field>
                  <Field label="الهاتف (اختياري)"><Input value={guest.phone} dir="ltr" inputMode="tel" onChange={(e) => setGuest({ ...guest, phone: e.target.value })} /></Field>
                </>
              )}
              <Field label="ملاحظة (اختياري)"><Input value={guest.note} maxLength={200} onChange={(e) => setGuest({ ...guest, note: e.target.value })} /></Field>
              <div className="flex flex-wrap gap-2">
                {seating.canAssignGuests && <Button size="sm" disabled={pending || !guest.name.trim()} onClick={() => act('assign')}>أجلس الضيف</Button>}
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => act('block')}>إغلاق</Button>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => act('free')}>تحرير</Button>
                <Button size="sm" variant="ghost" onClick={() => setPicked([])}>إلغاء التحديد</Button>
              </div>
              {!seating.canAssignGuests && <p className="text-xs text-muted">توزيع الضيوف بالأسماء خدمة إضافية («توزيع الضيوف على الطاولات»).</p>}
              <FormError message={error} />
            </section>
          )}
        </aside>
      </div>
      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-3 print:hidden">
          <h3 className="font-semibold text-navy">قائمة الجلوس</h3>
          <Input placeholder="ابحث باسم أو مقعد أو تذكرة…" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-ivory text-right text-muted"><tr><th className="p-3">المقعد</th><th className="p-3">الاسم</th><th className="p-3">الحالة</th><th className="p-3">تذكرة / ملاحظة</th></tr></thead>
            <tbody className="divide-y divide-sand/70">
              {list.map((h) => (
                <tr key={h.key}>
                  <td className="p-3 font-semibold">{h.label}</td>
                  <td className="p-3">{h.guestName ?? '—'}</td>
                  <td className="p-3">{SEAT_STATE_LABEL[h.state]}{h.checkedIn ? ' · دخل' : ''}</td>
                  <td className="p-3 text-muted"><span dir="ltr">{h.ticketCode ?? ''}</span> {h.note ?? ''}</td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={4} className="p-4 text-muted">لا أحد بعد.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
