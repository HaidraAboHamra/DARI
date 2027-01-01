'use client';

import {
  readScaleBarcode,
  SCALE_MODE_LABEL,
  SCALE_MODES,
  SCALE_PREFIX_CHOICES,
  SCALE_PRICE_FACTOR_LABEL,
  SCALE_PRICE_FACTORS,
  scaleQty,
  type ScaleSettings,
  STOCK_UNIT_LABEL,
  type StockUnit,
} from '@dari/contracts';
import { useState, useTransition } from 'react';
import { saveScale } from '@/actions/retail';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { money, number } from '@/lib/format';

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex min-h-10 min-w-12 items-center justify-center rounded-full px-3 text-sm font-semibold ${on ? 'bg-navy text-ivory' : 'bg-white text-navy ring-1 ring-sand'}`}>
      {children}
    </button>
  );
}

export function ScaleForm({ businessId, initial, items }: { businessId: string; initial: ScaleSettings; items: { plu: string; name: string; price: number; unit: StockUnit }[] }) {
  const [s, setS] = useState<ScaleSettings>(initial);
  const [test, setTest] = useState('');
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const set = (p: Partial<ScaleSettings>) => setS({ ...s, ...p });

  const read = test.trim() ? readScaleBarcode(test, { ...s, enabled: true }) : null;
  const item = read ? items.find((i) => Number(i.plu) === read.plu) : undefined;
  const valueDigits = 10 - s.pluLength;
  const sample = `${s.prefixes[0] ?? '21'}${'P'.repeat(s.pluLength)}${'V'.repeat(valueDigits)}C`;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="card flex flex-col gap-5 p-5">
        <div>
          <h2 className="text-xl font-bold text-navy">ميزان الملصقات</h2>
          <p className="text-sm text-muted">انسخ الإعداد من دليل الميزان أو من شاشة إعداداته. الكاشير سيقرأ الصنف والوزن (أو السعر) من الملصق مباشرة.</p>
        </div>
        <label className="flex min-h-10 items-center gap-3 font-semibold text-navy">
          <input type="checkbox" className="size-5" checked={s.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          لدي ميزان يطبع ملصقات باركود
        </label>
        <fieldset disabled={!s.enabled} className="flex flex-col gap-5 disabled:opacity-50">
          <Field label="بداية الباركود (البادئة)" hint="غالباً 21 أو 22، أو 27 و 28">
            <div className="flex flex-wrap gap-2">
              {SCALE_PREFIX_CHOICES.map((p) => (
                <Chip key={p} on={s.prefixes.includes(p)} onClick={() => set({ prefixes: s.prefixes.includes(p) ? s.prefixes.filter((x) => x !== p) : [...s.prefixes, p].sort() })}>{p}</Chip>
              ))}
            </div>
          </Field>
          <Field label="ماذا يطبع الميزان؟">
            <div className="flex flex-wrap gap-2">
              {SCALE_MODES.map((m) => <Chip key={m} on={s.mode === m} onClick={() => set({ mode: m })}>{SCALE_MODE_LABEL[m]}</Chip>)}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="خانات رقم الصنف">
              <Select value={s.pluLength} onChange={(e) => set({ pluLength: Number(e.target.value) as ScaleSettings['pluLength'] })}>
                {[4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
            {s.mode === 'price' && (
              <Field label="السعر المطبوع">
                <Select value={s.priceFactor} onChange={(e) => set({ priceFactor: Number(e.target.value) as ScaleSettings['priceFactor'] })}>
                  {SCALE_PRICE_FACTORS.map((f) => <option key={f} value={f}>{SCALE_PRICE_FACTOR_LABEL[f]}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <p className="rounded-xl bg-ivory p-3 font-mono text-sm" dir="ltr">
            {sample} <span className="font-sans text-muted" dir="rtl">— P رقم الصنف، V {s.mode === 'weight' ? 'الوزن بالغرام' : 'السعر'}، C رقم التحقق</span>
          </p>
        </fieldset>
        <FormError message={msg.error} />
        {msg.ok && <p className="text-sm font-semibold text-success">{msg.ok}</p>}
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveScale(businessId, s);
              setMsg(r.error ? { error: r.error } : { ok: r.message ?? 'حُفظ' });
            })
          }
        >
          {pending ? '…' : 'حفظ'}
        </Button>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <h2 className="text-xl font-bold text-navy">جرّب ملصقاً</h2>
        <Field label="امسح ملصقاً من الميزان أو اكتب أرقامه">
          <Input dir="ltr" inputMode="numeric" value={test} onChange={(e) => setTest(e.target.value.replace(/\D/g, ''))} placeholder="2100123012503" maxLength={13} />
        </Field>
        {test.length === 13 && !read && <p className="text-sm text-danger">هذا الرقم لا يطابق الإعداد (البادئة أو رقم التحقق).</p>}
        {read && (
          <div className="rounded-2xl bg-ivory p-4">
            <p className="text-sm text-muted">رقم الصنف {read.plu}</p>
            {item ? (
              <>
                <p className="font-semibold text-navy">{item.name}</p>
                <p className="text-sm">
                  {read.kind === 'weight' ? `الوزن ${number(read.grams)} غ` : `السعر ${money(read.amount)}`} ← الكمية {number(scaleQty(read, item.price, item.unit))} {STOCK_UNIT_LABEL[item.unit]}
                </p>
              </>
            ) : (
              <p className="text-sm text-danger">لا صنف بهذا الرقم. ضعه في «إعدادات» الصنف من صفحة المخزون.</p>
            )}
          </div>
        )}
        <div>
          <h3 className="mb-2 text-sm font-bold text-navy">أصناف الميزان ({number(items.length)})</h3>
          {items.length === 0 ? (
            <p className="text-sm text-muted">لا أصناف بعد. من صفحة المخزون اضغط «إعدادات» بجانب الصنف واكتب رقمه على الميزان.</p>
          ) : (
            <ul className="divide-y divide-sand/70 text-sm">
              {items.map((i) => (
                <li key={i.plu} className="flex justify-between gap-3 py-2"><span>{i.name}</span><span className="font-mono" dir="ltr">{i.plu}</span></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
