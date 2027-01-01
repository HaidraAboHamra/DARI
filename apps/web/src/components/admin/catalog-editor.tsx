'use client';

import {
  type BillingCatalog,
  type BundleDef,
  MERCHANT_AUDIENCE_LABEL,
  MERCHANT_AUDIENCES,
  MERCHANT_SERVICE_INFO,
  MERCHANT_SERVICES,
  PAID_PLAN_IDS,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  PLANS,
  priceFor,
  type ProductPrice,
} from '@dari/contracts';
import { useActionState, useState } from 'react';
import { activateBundle, saveCatalog } from '@/actions/billing';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { LiraInput } from '@/components/ui/lira-input';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { lira, money } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

const cell = 'w-24 rounded-lg border border-sand bg-white px-2 py-1 text-sm tabular-nums';

/** One row of numbers for a product: price, discounts, trial, on sale. */
function PriceCells({ value, onChange }: { value: ProductPrice; onChange: (v: ProductPrice) => void }) {
  const num = (k: keyof Omit<ProductPrice, 'active' | 'monthlyPrice'>, max: number) => (
    <td className="p-2">
      <input
        type="number"
        min={0}
        max={max}
        className={cell}
        value={value[k]}
        aria-label={k}
        onChange={(e) => onChange({ ...value, [k]: Math.max(0, Math.min(max, Number(e.target.value) || 0)) })}
      />
    </td>
  );
  return (
    <>
      <td className="p-2">
        <LiraInput plain className={cell} value={value.monthlyPrice} aria-label="السعر الشهري" onChange={(v) => onChange({ ...value, monthlyPrice: Math.max(0, Math.min(100_000_000, v ?? 0)) })} />
      </td>
      {num('quarterlyDiscount', 90)}
      {num('annualDiscount', 90)}
      {num('trialDays', 90)}
      <td className="p-2 text-center">
        <input type="checkbox" checked={value.active} aria-label="معروض للبيع" onChange={(e) => onChange({ ...value, active: e.target.checked })} />
      </td>
      <td className="p-2 text-xs text-muted tabular-nums">{lira(priceFor(value, 12))}</td>
    </>
  );
}

const HEAD = (
  <tr className="text-start text-xs text-muted">
    <th className="p-2 text-start">المنتج</th>
    <th className="p-2 text-start">السعر الشهري</th>
    <th className="p-2 text-start">خصم 3 أشهر %</th>
    <th className="p-2 text-start">خصم سنوي %</th>
    <th className="p-2 text-start">أيام تجربة</th>
    <th className="p-2">معروض</th>
    <th className="p-2 text-start">سعر السنة</th>
  </tr>
);

/**
 * The whole catalogue in one form: plans, every service and the bundles. Saving replaces the
 * catalogue; the API keeps the previous one in the audit log and applies new prices to new
 * requests only — what was paid stays paid.
 */
export function CatalogEditor({ initial, canEdit }: { initial: BillingCatalog; canEdit: boolean }) {
  const [catalog, setCatalog] = useState(initial);
  const [state, action] = useActionState(saveCatalog, {});
  const setBundle = (i: number, b: BundleDef) => setCatalog({ ...catalog, bundles: catalog.bundles.map((x, j) => (j === i ? b : x)) });

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="catalog" value={JSON.stringify(catalog)} />
      <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-6">
        <div className="card overflow-x-auto p-2">
          <table className="w-full min-w-[720px] text-sm">
            <thead>{HEAD}</thead>
            <tbody className="divide-y divide-sand/70">
              {PAID_PLAN_IDS.map((p) => (
                <tr key={p}>
                  <th className="p-2 text-start font-bold text-navy">باقة {PLANS[p].nameAr}</th>
                  <PriceCells value={catalog.plans[p]} onChange={(v) => setCatalog({ ...catalog, plans: { ...catalog.plans, [p]: v } })} />
                </tr>
              ))}
              {MERCHANT_SERVICES.map((s) => (
                <tr key={s}>
                  <th className="p-2 text-start font-semibold">{MERCHANT_SERVICE_INFO[s].nameAr}</th>
                  <PriceCells value={catalog.services[s]} onChange={(v) => setCatalog({ ...catalog, services: { ...catalog.services, [s]: v } })} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-navy">الحزم</h3>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setCatalog({
                  ...catalog,
                  bundles: [...catalog.bundles, { id: `pack-${catalog.bundles.length + 1}`, nameAr: 'حزمة جديدة', description: '', services: [], audiences: [], monthlyPrice: 0, quarterlyDiscount: 5, annualDiscount: 15, trialDays: 0, active: false }],
                })
              }
            >
              + حزمة
            </Button>
          </div>
          {catalog.bundles.map((b, i) => {
            const separately = b.services.reduce((sum, s) => sum + catalog.services[s].monthlyPrice, 0);
            return (
              <div key={i} className="card flex flex-col gap-3 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="الاسم">
                    <Input value={b.nameAr} maxLength={60} onChange={(e) => setBundle(i, { ...b, nameAr: e.target.value })} />
                  </Field>
                  <Field label="المعرّف (إنجليزي، لا يتغير بعد البيع)">
                    <Input value={b.id} dir="ltr" maxLength={40} onChange={(e) => setBundle(i, { ...b, id: e.target.value.toLowerCase() })} />
                  </Field>
                  <Field label="الوصف">
                    <Input value={b.description} maxLength={300} onChange={(e) => setBundle(i, { ...b, description: e.target.value })} />
                  </Field>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>{HEAD}</thead>
                    <tbody>
                      <tr>
                        <th className="p-2 text-start text-xs text-muted">منفصلة: {lira(separately)}</th>
                        <PriceCells value={b} onChange={(v) => setBundle(i, { ...b, ...v })} />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="mb-1 text-xs font-semibold text-muted">الخدمات (خدمتان على الأقل)</legend>
                  {MERCHANT_SERVICES.map((s) => (
                    <Toggle key={s} on={b.services.includes(s)} label={MERCHANT_SERVICE_INFO[s].nameAr} onChange={(on) => setBundle(i, { ...b, services: on ? [...b.services, s] : b.services.filter((x) => x !== s) })} />
                  ))}
                </fieldset>
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="mb-1 text-xs font-semibold text-muted">تُقترح على (بلا اختيار = الجميع)</legend>
                  {MERCHANT_AUDIENCES.map((a) => (
                    <Toggle key={a} on={b.audiences.includes(a)} label={MERCHANT_AUDIENCE_LABEL[a]} onChange={(on) => setBundle(i, { ...b, audiences: on ? [...b.audiences, a] : b.audiences.filter((x) => x !== a) })} />
                  ))}
                </fieldset>
                <div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setCatalog({ ...catalog, bundles: catalog.bundles.filter((_, j) => j !== i) })}>
                    حذف الحزمة من الكتالوج
                  </Button>
                  <p className="text-xs text-muted">الحذف يوقف بيعها فقط؛ من اشتراها تبقى خدماتها حتى نهاية مدتها.</p>
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
      {canEdit && (
        <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-2xl bg-navy/95 p-3 shadow-lg">
          <SubmitButton>حفظ الأسعار</SubmitButton>
          <Button type="button" variant="ghost" className="text-ivory" onClick={() => setCatalog(initial)}>
            تراجع عن التعديلات
          </Button>
          {state.ok ? <p role="status" className="text-sm font-semibold text-champagne">{state.message}</p> : <FormError message={state.error} />}
        </div>
      )}
    </form>
  );
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-gold bg-gold/15 text-navy' : 'border-sand text-muted'}`}
    >
      {on ? '✓ ' : ''}
      {label}
    </button>
  );
}

/** Staff: activate a bundle for one business once its payment is in. */
export function BundleActivation({ businesses, bundles }: { businesses: { id: string; name: string }[]; bundles: BundleDef[] }) {
  const [state, action] = useActionState(activateBundle, {});
  const [key] = useState(requestKey);
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <input type="hidden" name="idempotencyKey" value={key} />
      <Field label="المنشأة">
        <Select name="businessId" required>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="الحزمة">
        <Select name="bundleId" required>
          {bundles.map((b) => (
            <option key={b.id} value={b.id}>
              {b.nameAr} — {money(b.monthlyPrice)}/شهر
            </option>
          ))}
        </Select>
      </Field>
      <Field label="المدة (أشهر)">
        <Input name="months" type="number" min={1} max={24} defaultValue={1} />
      </Field>
      <Field label="المبلغ المستلم">
        <Input name="amount" inputMode="decimal" required />
      </Field>
      <Field label="طريقة الدفع">
        <Select name="method">
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="رقم الإيصال (اختياري)">
        <Input name="reference" maxLength={120} />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton>تأكيد الاستلام وتفعيل الحزمة</SubmitButton>
        {state.ok ? <p role="status" className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />}
      </div>
    </form>
  );
}

