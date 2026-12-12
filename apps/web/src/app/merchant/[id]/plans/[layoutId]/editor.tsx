'use client';

import {
  isTable,
  LAYOUT_ITEM_LABEL,
  LAYOUT_KIND_LABEL,
  LAYOUT_KINDS,
  type LayoutItem,
  type LayoutItemType,
  layoutId,
  type LayoutKind,
  layoutSeats,
  newItem,
  SEATED_ITEMS,
  type SeatingLayout,
  ZONE_COLORS,
} from '@dari/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { deleteLayout, saveLayout } from '@/actions/seating';
import { PlanCanvas } from '@/components/seating/plan-canvas';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

const ADD: LayoutItemType[] = ['round_table', 'rect_table', 'row', 'seat', 'stage', 'area', 'label'];
const HISTORY = 50;

/** The drawing board: drag items, set seats and zones, save. Ctrl+Z undoes, Delete removes, arrows nudge. */
export function PlanEditor({ businessId, layoutId: id, initial }: { businessId: string; layoutId: string; initial: { name: string; kind: LayoutKind; layout: SeatingLayout } }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [kind, setKind] = useState<LayoutKind>(initial.kind);
  const [layout, setLayout] = useState<SeatingLayout>(initial.layout);
  const [past, setPast] = useState<SeatingLayout[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const seats = useMemo(() => layoutSeats(layout).length, [layout]);
  const selected = layout.items.find((i) => i.id === selectedId) ?? null;

  /** Every change goes through here so it can be undone. Drags coalesce into one step. */
  const change = useCallback((next: SeatingLayout | ((l: SeatingLayout) => SeatingLayout), coalesce = false) => {
    setLayout((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      if (!coalesce) setPast((p) => [...p.slice(-HISTORY + 1), prev]);
      return value;
    });
    setDirty(true);
    setMessage(null);
  }, []);
  const patch = (itemId: string, p: Partial<LayoutItem>) => change((l) => ({ ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, ...p } : i)) }));

  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      setLayout(p[p.length - 1]!);
      setDirty(true);
      return p.slice(0, -1);
    });
  }, []);

  const nextTableNo = () => {
    const nums = layout.items.filter((i) => isTable(i.type)).map((i) => Number(i.label.replace(/\D/g, '')) || 0);
    return (nums.length ? Math.max(...nums) : 0) + 1;
  };
  const add = (type: LayoutItemType) => {
    const label = isTable(type) ? (kind === 'restaurant' ? String(nextTableNo()) : `طاولة ${nextTableNo()}`) : '';
    const item = newItem(type, Math.round(layout.width / 2), Math.round(layout.height / 2), label, SEATED_ITEMS.has(type) ? (layout.zones[0]?.id ?? null) : null);
    change((l) => ({ ...l, items: [...l.items, item] }));
    setSelectedId(item.id);
  };
  const remove = useCallback(() => {
    if (!selectedId) return;
    change((l) => ({ ...l, items: l.items.filter((i) => i.id !== selectedId) }));
    setSelectedId(null);
  }, [selectedId, change]);
  const duplicate = useCallback(() => {
    const it = layout.items.find((i) => i.id === selectedId);
    if (!it) return;
    const copy: LayoutItem = { ...it, id: layoutId(), x: it.x + 40, y: it.y + 40, label: isTable(it.type) ? (kind === 'restaurant' ? String(nextTableNo()) : `طاولة ${nextTableNo()}`) : it.label };
    change((l) => ({ ...l, items: [...l.items, copy] }));
    setSelectedId(copy.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.items, selectedId, kind, change]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, select, textarea');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        undo();
        return;
      }
      if (typing || !selectedId) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicate();
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 25 : 5;
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
        change((l) => ({ ...l, items: l.items.map((i) => (i.id === selectedId ? { ...i, x: i.x + dx!, y: i.y + dy! } : i)) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, undo, remove, duplicate, change]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = () =>
    start(async () => {
      const r = await saveLayout(businessId, id, { name, kind, layout });
      setMessage({ ok: !!r.ok, text: r.ok ? (r.message ?? 'حُفظ') : (r.error ?? 'تعذّر الحفظ') });
      if (r.ok) setDirty(false);
    });

  const zones = layout.zones;
  const setZones = (z: typeof zones) => change((l) => ({ ...l, zones: z, items: l.items.map((i) => (i.zoneId && !z.some((x) => x.id === i.zoneId) ? { ...i, zoneId: null } : i)) }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1"><Field label="اسم المخطط"><Input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></Field></div>
        <Field label="النوع"><Select value={kind} onChange={(e) => { setKind(e.target.value as LayoutKind); setDirty(true); }}>{LAYOUT_KINDS.map((k) => <option key={k} value={k}>{LAYOUT_KIND_LABEL[k]}</option>)}</Select></Field>
        <div className="flex items-center gap-2 pb-1 text-sm text-muted">{number(seats)} مقعد · {number(layout.items.filter((i) => isTable(i.type)).length)} طاولة</div>
        <Button onClick={save} disabled={pending || !dirty}>{pending ? 'جارٍ الحفظ…' : dirty ? 'حفظ' : 'محفوظ'}</Button>
        <Button variant="ghost" onClick={undo} disabled={!past.length}>تراجع</Button>
      </div>
      {message && (message.ok ? <p className="text-sm font-semibold text-success">{message.text}</p> : <FormError message={message.text} />)}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {ADD.map((t) => (
              <button key={t} type="button" onClick={() => add(t)} className="rounded-full border border-sand bg-white px-3 py-1.5 text-sm font-semibold text-navy hover:border-gold">
                + {LAYOUT_ITEM_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="card overflow-x-auto p-2">
            <PlanCanvas layout={layout} kind={kind} editor={{ selectedId, onSelect: setSelectedId, onMove: (itemId, x, y) => change((l) => ({ ...l, items: l.items.map((i) => (i.id === itemId ? { ...i, x, y } : i)) }), true) }} />
          </div>
          <p className="text-xs text-muted">اسحب أي عنصر لتحريكه. الأسهم للتحريك الدقيق (Shift أسرع)، Delete للحذف، Ctrl+D للتكرار، Ctrl+Z للتراجع.</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="عرض اللوحة"><Input key={layout.width} type="number" min={200} max={10000} defaultValue={layout.width} onBlur={(e) => { const v = Math.min(10000, Math.max(200, Number(e.target.value) || 200)); if (v !== layout.width) change({ ...layout, width: v }); else e.target.value = String(v); }} className="w-28" /></Field>
            <Field label="ارتفاع اللوحة"><Input key={layout.height} type="number" min={200} max={10000} defaultValue={layout.height} onBlur={(e) => { const v = Math.min(10000, Math.max(200, Number(e.target.value) || 200)); if (v !== layout.height) change({ ...layout, height: v }); else e.target.value = String(v); }} className="w-28" /></Field>
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          {selected ? (
            <section className="card flex flex-col gap-3 p-4">
              <h3 className="font-semibold text-navy">{LAYOUT_ITEM_LABEL[selected.type]}</h3>
              <Field label={selected.type === 'row' ? 'حرف الصف' : selected.type === 'label' ? 'النص' : 'الاسم / الرقم'}>
                <Input value={selected.label} maxLength={60} onChange={(e) => patch(selected.id, { label: e.target.value })} />
              </Field>
              {SEATED_ITEMS.has(selected.type) && selected.type !== 'seat' && (
                <Field label="عدد الكراسي"><Input type="number" min={0} max={200} value={selected.seats} onChange={(e) => patch(selected.id, { seats: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} /></Field>
              )}
              {!SEATED_ITEMS.has(selected.type) || isTable(selected.type) ? (
                <div className="grid grid-cols-2 gap-2">
                  <Field label={selected.type === 'round_table' ? 'القطر' : 'العرض'}><Input type="number" min={10} max={5000} value={selected.w} onChange={(e) => patch(selected.id, { w: Math.max(10, Number(e.target.value) || 10), ...(selected.type === 'round_table' && { h: Math.max(10, Number(e.target.value) || 10) }) })} /></Field>
                  {selected.type !== 'round_table' && <Field label="الارتفاع"><Input type="number" min={10} max={5000} value={selected.h} onChange={(e) => patch(selected.id, { h: Math.max(10, Number(e.target.value) || 10) })} /></Field>}
                </div>
              ) : null}
              <Field label={`الدوران: ${selected.rotation}°`}><input type="range" min={-180} max={180} step={5} value={selected.rotation} onChange={(e) => patch(selected.id, { rotation: Number(e.target.value) })} className="accent-gold" /></Field>
              {SEATED_ITEMS.has(selected.type) && (
                <Field label="المنطقة (السعر)">
                  <Select value={selected.zoneId ?? ''} onChange={(e) => patch(selected.id, { zoneId: e.target.value || null })}>
                    <option value="">بدون منطقة (السعر الأساسي)</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                  </Select>
                </Field>
              )}
              {isTable(selected.type) && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selected.wholeTable} onChange={(e) => patch(selected.id, { wholeTable: e.target.checked })} className="accent-gold" />
                  تُحجز الطاولة كاملة (عائلة / VIP)
                </label>
              )}
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={duplicate}>تكرار</Button>
                <Button size="sm" variant="danger" onClick={remove}>حذف</Button>
              </div>
            </section>
          ) : (
            <p className="card p-4 text-sm text-muted">اضغط على عنصر لتعديله، أو أضف عنصراً من الأعلى.</p>
          )}

          <section className="card flex flex-col gap-3 p-4">
            <h3 className="font-semibold text-navy">المناطق والأسعار</h3>
            {zones.map((z, i) => (
              <div key={z.id} className="flex flex-col gap-2 rounded-2xl border border-sand p-2">
                <div className="flex items-center gap-2">
                  <input type="color" aria-label="اللون" value={z.color} onChange={(e) => setZones(zones.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="h-8 w-8 shrink-0 cursor-pointer rounded" />
                  <Input aria-label="اسم المنطقة" value={z.name} maxLength={40} onChange={(e) => setZones(zones.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <button type="button" aria-label="حذف المنطقة" onClick={() => setZones(zones.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-full text-lg text-danger hover:bg-danger/10">×</button>
                </div>
                <Input aria-label="سعر المقعد" inputMode="numeric" placeholder="السعر الأساسي للفعالية" value={z.price ?? ''} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setZones(zones.map((x, j) => (j === i ? { ...x, price: v ? Number(v) : null } : x))); }} />
                {z.price != null && <span className="text-xs text-muted">{money(z.price)} للمقعد</span>}
              </div>
            ))}
            {zones.length < 20 && (
              <Button size="sm" variant="secondary" onClick={() => setZones([...zones, { id: layoutId('z'), name: `منطقة ${zones.length + 1}`, color: ZONE_COLORS[zones.length % ZONE_COLORS.length]!, price: null }])}>+ منطقة</Button>
            )}
          </section>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (!confirm('حذف هذا المخطط نهائياً؟ الفعاليات المرتبطة به تحتفظ بنسختها.')) return;
              start(async () => {
                await deleteLayout(businessId, id);
                router.push(`/merchant/${businessId}/plans`);
              });
            }}
          >
            حذف المخطط
          </Button>
        </aside>
      </div>
    </div>
  );
}
