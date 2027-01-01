'use client';

import { type DebtReminder, liraText, VOUCHER_KIND_LABEL, type VoucherKind } from '@dari/contracts';
import { useActionState, useState, useTransition } from 'react';
import { createParty, recordVoucher, remindParty, setDollarRate } from '@/actions/books';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

export function NewPartyForm({ businessId, kind }: { businessId: string; kind: 'customer' | 'supplier' }) {
  const [state, action] = useActionState(createParty.bind(null, businessId), {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input type="hidden" name="kind" value={kind} />
      <Field label="الاسم" error={e.name}><Input name="name" required minLength={2} /></Field>
      <Field label="الهاتف" error={e.phone} hint="للتذكير عبر واتساب"><Input name="phone" dir="ltr" inputMode="tel" placeholder="+9639…" /></Field>
      {kind === 'customer' && <Field label="سقف الدين (ل.س)" error={e.creditLimit} hint="فارغ = بلا سقف"><Input name="creditLimit" inputMode="decimal" /></Field>}
      <Field label="ملاحظة"><Input name="note" /></Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="…">{kind === 'customer' ? 'إضافة زبون' : 'إضافة مورد'}</SubmitButton>
        <FormError message={state.error} />
      </div>
    </form>
  );
}

export function VoucherForm({ businessId, partyId, kinds }: { businessId: string; partyId: string; kinds: VoucherKind[] }) {
  const [state, action] = useActionState(recordVoucher.bind(null, businessId, partyId), {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <Field label="الحركة"><Select name="kind">{kinds.map((k) => <option key={k} value={k}>{VOUCHER_KIND_LABEL[k]}</option>)}</Select></Field>
      <Field label="العملة"><Select name="currency"><option value="SYP">ليرة</option><option value="USD">دولار</option></Select></Field>
      <Field label="المبلغ" error={e.amount}><Input name="amount" inputMode="decimal" required /></Field>
      <Field label="التاريخ" error={e.date} hint="فارغ = اليوم"><Input name="date" type="date" /></Field>
      <div className="sm:col-span-3"><Field label="البيان"><Input name="memo" placeholder="مثال: دفعة على الحساب" /></Field></div>
      <div className="flex items-end gap-3">
        <SubmitButton pendingText="…">تسجيل</SubmitButton>
      </div>
      <div className="sm:col-span-4">
        {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
        <FormError message={state.error} />
      </div>
    </form>
  );
}

export function RemindButton({ businessId, partyId }: { businessId: string; partyId: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ reminder?: DebtReminder; error?: string } | null>(null);
  const r = result?.reminder;
  return (
    <div className="flex flex-col gap-3">
      <Button variant="primary" size="sm" disabled={pending} onClick={() => start(async () => setResult(await remindParty(businessId, partyId)))}>
        {pending ? '…' : 'ذكّره بالدين'}
      </Button>
      {result?.error && <FormError message={result.error} />}
      {r && (
        <div className="rounded-2xl border-2 border-gold bg-white p-4 text-navy">
          <p className="font-semibold">{r.sentInApp ? 'وصل التذكير إلى تطبيق داري عنده' : 'التذكير جاهز للإرسال'}</p>
          <p className="mt-1 text-sm text-muted">{r.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.whatsappUrl && <a className="rounded-full bg-gold px-4 py-2 text-sm font-semibold text-navy" href={r.whatsappUrl} target="_blank" rel="noreferrer">أرسل عبر واتساب</a>}
            {r.smsUrl && <a className="rounded-full border border-navy px-4 py-2 text-sm font-semibold" href={r.smsUrl}>رسالة SMS</a>}
          </div>
          {!r.phone && <p className="mt-2 text-xs text-muted">أضف رقم هاتفه لترسل التذكير عبر واتساب.</p>}
        </div>
      )}
    </div>
  );
}

export function RateForm({ businessId, current }: { businessId: string; current?: number }) {
  const [state, action] = useActionState(setDollarRate.bind(null, businessId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <Field label="سعر الدولار اليوم (ل.س)" error={state.fieldErrors?.rate}><Input name="rate" inputMode="decimal" required placeholder={current ? liraText(current) : '130'} className="w-40" /></Field>
      <SubmitButton size="sm" pendingText="…">اعتماد</SubmitButton>
      {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
      <FormError message={state.error} />
    </form>
  );
}
