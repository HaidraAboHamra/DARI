'use client';

import { parseLira, parseNumber } from '@dari/contracts';
import { useActionState, useState, useTransition } from 'react';
import { countItem, createPurchase, type PurchaseDraft } from '@/actions/books';
import type { ActionState } from '@/lib/action-result';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { money, number } from '@/lib/format';

type Line = { productId: string; qty: string; unitPrice: string; lot: string; expiresOn: string };
const empty = (): Line => ({ productId: '', qty: '', unitPrice: '', lot: '', expiresOn: '' });
const n = (v: string) => parseNumber(v) ?? 0;

/** A supplier's invoice: goods in at cost, paid now or left as a debt to the supplier. */
export function PurchaseForm({ businessId, suppliers, products }: { businessId: string; suppliers: { id: string; name: string }[]; products: { id: string; name: string }[] }) {
  const [partyId, setPartyId] = useState(suppliers[0]?.id ?? '');
  const [currency, setCurrency] = useState<'SYP' | 'USD'>('SYP');
  const [supplierRef, setSupplierRef] = useState('');
  const [paid, setPaid] = useState('');
  const [lines, setLines] = useState<Line[]>([empty()]);
  const [state, setState] = useState<ActionState>({});
  const [pending, start] = useTransition();

  /** Dollars go as typed; lira go in stored units. */
  const price = (v: string) => (currency === 'USD' ? n(v) : (parseLira(v) ?? 0));
  const valid = lines.filter((l) => l.productId && n(l.qty) > 0 && price(l.unitPrice) > 0);
  const total = valid.reduce((s, l) => s + n(l.qty) * price(l.unitPrice), 0);
  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = () =>
    start(async () => {
      const draft: PurchaseDraft = {
        partyId,
        currency,
        supplierRef: supplierRef.trim() || undefined,
        paid: paid ? price(paid) : undefined,
        lines: valid.map((l) => ({ productId: l.productId, qty: n(l.qty), unitPrice: price(l.unitPrice), lot: l.lot.trim() || undefined, expiresOn: l.expiresOn || undefined })),
      };
      const result = await createPurchase(businessId, draft);
      setState(result);
      if (result.ok) { setLines([empty()]); setPaid(''); setSupplierRef(''); }
    });

  if (!suppliers.length) return <p className="text-sm text-muted">أضف مورداً أولاً من «الحسابات والديون ← علينا (الموردون)».</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="المورد"><Select value={partyId} onChange={(e) => setPartyId(e.target.value)}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="العملة"><Select value={currency} onChange={(e) => setCurrency(e.target.value as 'SYP' | 'USD')}><option value="SYP">ليرة</option><option value="USD">دولار</option></Select></Field>
        <Field label="رقم فاتورة المورد"><Input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} /></Field>
        <Field label="المدفوع الآن" hint="الباقي يبقى ديناً للمورد"><Input value={paid} onChange={(e) => setPaid(e.target.value)} inputMode="decimal" /></Field>
      </div>
      <div className="flex flex-col gap-2">
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 rounded-2xl border border-sand p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
            <Select aria-label="الصنف" value={l.productId} onChange={(e) => set(i, { productId: e.target.value })}>
              <option value="">— الصنف —</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <Input aria-label="الكمية" placeholder="الكمية" inputMode="decimal" value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} />
            <Input aria-label="سعر الوحدة" placeholder="سعر الوحدة" inputMode="decimal" value={l.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} />
            <Input aria-label="رقم الدفعة" placeholder="الدفعة (اختياري)" value={l.lot} onChange={(e) => set(i, { lot: e.target.value })} />
            <Input aria-label="تاريخ الانتهاء" type="date" value={l.expiresOn} onChange={(e) => set(i, { expiresOn: e.target.value })} />
            <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [empty()]))}>حذف</Button>
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setLines((ls) => [...ls, empty()])}>+ صنف</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={pending || !valid.length || !partyId} onClick={submit}>{pending ? 'جارٍ الحفظ…' : 'تسجيل الفاتورة'}</Button>
        <span className="text-sm text-muted tabular-nums">الإجمالي: {currency === 'USD' ? `$${number(total)}` : money(total)}</span>
        {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
        <FormError message={state.error} />
      </div>
    </div>
  );
}

export function CountCell({ businessId, productId, qty }: { businessId: string; productId: string; qty: number }) {
  const [state, action] = useActionState(countItem.bind(null, businessId), {});
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="productId" value={productId} />
      <div className="w-24 shrink-0"><Input name="counted" aria-label="العدد الفعلي" defaultValue={String(qty)} inputMode="decimal" /></div>
      <SubmitButton size="sm" variant="ghost" pendingText="…">جرد</SubmitButton>
      {state.ok && <span className="text-xs text-success">✓</span>}
      {state.error && <span className="text-xs text-danger" title={state.error}>!</span>}
    </form>
  );
}
