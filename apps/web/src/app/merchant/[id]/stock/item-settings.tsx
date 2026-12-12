'use client';

import { type InventoryItem, STOCK_UNIT_LABEL, STOCK_UNITS } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { saveItemSettings } from '@/actions/retail';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';

/**
 * Per-item settings, with the retail fields only where they matter:
 * scale code (PLU) for shops, active ingredient and prescription for pharmacies.
 */
export function ItemSettings({ businessId, item, pack }: { businessId: string; item: InventoryItem; pack: 'grocery' | 'pharmacy' | null }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({
    unit: item.unit as string,
    soldByWeight: item.soldByWeight,
    reorderLevel: item.reorderLevel === null ? '' : String(item.reorderLevel),
    trackBatches: item.trackBatches,
    barcodes: item.barcodes.join(' '),
    plu: item.plu ?? '',
    genericName: item.genericName ?? '',
    rxOnly: item.rxOnly,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<typeof d>) => setD({ ...d, ...p });

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-semibold text-gold-deep ring-1 ring-sand hover:ring-gold">
        إعدادات
      </button>
    );
  }
  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveItemSettings(businessId, item.product.id, {
        unit: d.unit,
        soldByWeight: d.soldByWeight,
        reorderLevel: d.reorderLevel === '' ? null : Number(d.reorderLevel),
        trackBatches: d.trackBatches,
        barcodes: d.barcodes.split(/[\s,،]+/).filter(Boolean),
        plu: d.plu.trim() || null,
        genericName: d.genericName.trim() || null,
        rxOnly: d.rxOnly,
      });
      if (r.error) setError(r.error);
      else setOpen(false);
    });

  return (
    <div className="flex min-w-[300px] flex-col gap-3 rounded-2xl bg-ivory p-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="الوحدة">
          <Select value={d.unit} onChange={(e) => set({ unit: e.target.value })}>
            {STOCK_UNITS.map((u) => <option key={u} value={u}>{STOCK_UNIT_LABEL[u]}</option>)}
          </Select>
        </Field>
        <Field label="حدّ إعادة الطلب"><Input inputMode="decimal" value={d.reorderLevel} onChange={(e) => set({ reorderLevel: e.target.value })} /></Field>
      </div>
      <Field label="الباركود" hint="أكثر من رمز؟ افصل بينها بمسافة"><Input dir="ltr" value={d.barcodes} onChange={(e) => set({ barcodes: e.target.value })} /></Field>
      {pack === 'grocery' && (
        <Field label="رقم الصنف على الميزان (PLU)" hint="الرقم الذي تبرمجه على الميزان لهذا الصنف">
          <Input dir="ltr" inputMode="numeric" maxLength={6} value={d.plu} onChange={(e) => set({ plu: e.target.value.replace(/\D/g, '') })} />
        </Field>
      )}
      {pack === 'pharmacy' && (
        <Field label="المادة الفعالة" hint="مثل Paracetamol — للبحث وعرض البدائل">
          <Input dir="ltr" value={d.genericName} onChange={(e) => set({ genericName: e.target.value })} />
        </Field>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <label className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-4" checked={d.soldByWeight} onChange={(e) => set({ soldByWeight: e.target.checked })} />يُباع بالوزن</label>
        <label className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-4" checked={d.trackBatches} onChange={(e) => set({ trackBatches: e.target.checked })} />تتبّع الدفعات والصلاحية</label>
        {pack === 'pharmacy' && <label className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-4" checked={d.rxOnly} onChange={(e) => set({ rxOnly: e.target.checked })} />يُصرف بوصفة طبية</label>}
      </div>
      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={save} disabled={pending}>{pending ? '…' : 'حفظ'}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>إلغاء</Button>
      </div>
    </div>
  );
}
