'use client';

import { type AdminCourier, COURIER_CASH_MODE_LABEL, COURIER_CASH_MODES, type DeliverySettings, liraText } from '@dari/contracts';
import { useActionState, useState } from 'react';
import { reviewCourier, saveCourierCash, saveDeliverySettings, settleCourier } from '@/actions/deliveries';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import type { ActionState } from '@/lib/action-result';
import { money } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

const Result = ({ state }: { state: ActionState }) => (state.ok ? <p role="status" className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />);

export function ReviewCourier({ courier: c }: { courier: AdminCourier }) {
  const waiting = c.status === 'pending';
  const [approved, approve] = useActionState(reviewCourier.bind(null, c.userId, 'approved'), {});
  const [stopped, stop] = useActionState(reviewCourier.bind(null, c.userId, waiting ? 'rejected' : 'suspended'), {});
  return (
    <div className="flex flex-wrap items-center gap-2">
      {c.status !== 'approved' && <form action={approve}><SubmitButton size="sm" pendingText="…">{waiting ? 'اعتماد' : 'إعادة التفعيل'}</SubmitButton></form>}
      {(waiting || c.status === 'approved') && (
        <form action={stop} className="flex items-center gap-2">
          <Input name="note" required minLength={3} placeholder="السبب (يصل إليه)" aria-label="السبب" className="!w-44 !py-2" />
          <SubmitButton size="sm" variant="danger" pendingText="…">{waiting ? 'رفض' : 'إيقاف'}</SubmitButton>
        </form>
      )}
      <Result state={approved.error ? approved : stopped} />
    </div>
  );
}

/** How this courier handles the cash of shop orders, and how much of it he may hold. */
export function CashForm({ courier: c }: { courier: AdminCourier }) {
  const [state, action] = useActionState(saveCourierCash.bind(null, c.userId), {});
  const [mode, setMode] = useState(c.cashMode);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="min-w-56 flex-1">
        <Field label="نقد طلبات المحلات">
          <Select name="cashMode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="!py-2">{COURIER_CASH_MODES.map((m) => <option key={m} value={m}>{COURIER_CASH_MODE_LABEL[m]}</option>)}</Select>
        </Field>
      </div>
      <div className="w-36"><Field label="الحد الأعلى (ل.س)"><Input name="cashLimit" inputMode="decimal" defaultValue={liraText(c.cashLimit)} className="!py-2" /></Field></div>
      <SubmitButton size="sm" variant="secondary" pendingText="…">حفظ</SubmitButton>
      <Result state={state} />
    </form>
  );
}

/** He brought Dari's cash. One key per form, so a second tap never counts it twice. */
export function SettleForm({ courier: c }: { courier: AdminCourier }) {
  const [key] = useState(requestKey);
  const [state, action] = useActionState(settleCourier.bind(null, c.userId, key), {});
  if (state.ok) return <Result state={state} />;
  return (
    <form action={action} onSubmit={(e) => !window.confirm('تأكيد استلام هذا المبلغ نقداً من المندوب؟') && e.preventDefault()} className="flex flex-wrap items-end gap-2">
      <div className="w-40"><Field label={`عليه ${money(-c.balance)}: استلمت منه`}><Input name="amount" inputMode="decimal" required defaultValue={liraText(-c.balance)} className="!py-2" /></Field></div>
      <SubmitButton size="sm" pendingText="…">سجّل الاستلام</SubmitButton>
      <Result state={state} />
    </form>
  );
}

const NUMBERS: [keyof DeliverySettings, string, string?][] = [
  ['offerSeconds', 'مهلة الرد على العرض (ثانية)', 'بعدها ينتقل إلى المندوب التالي'],
  ['stepSeconds', 'توسيع دائرة البحث كل (ثانية)'],
  ['maxActive', 'أكثر عدد توصيلات مع مندوب واحد'],
  ['alertMinutes', 'تنبيهكم إن لم يقبل أحد بعد (دقيقة)'],
  ['unansweredMinutes', 'إلغاء طلب لم يردّ عليه المحل بعد (دقيقة)'],
];
const AMOUNTS: [keyof DeliverySettings, string, string?][] = [
  ['cashLimit', 'حدّ النقد للمندوب الجديد (ل.س)'],
  ['maxBudget', '«اشترِ لي»: أعلى مبلغ (ل.س)'],
  ['newCustomerBudget', '«اشترِ لي»: أعلى مبلغ لزبون جديد (ل.س)', 'حتى تصله أول توصيلة'],
];

export function DispatchSettingsForm({ settings: s }: { settings: DeliverySettings }) {
  const [state, action] = useActionState(saveDeliverySettings, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="دوائر البحث حول المحل (كم)" hint="من الأقرب إلى الأبعد، بينها فاصلة"><Input name="radiiKm" dir="ltr" defaultValue={s.radiiKm.join(', ')} required /></Field>
      <Field label="حصة داري من أجرة التوصيل (٪)"><Input name="commission" inputMode="decimal" defaultValue={s.commissionBps / 100} required /></Field>
      {NUMBERS.map(([name, label, hint]) => <Field key={name} label={label} hint={hint}><Input name={name} inputMode="numeric" defaultValue={Number(s[name])} required /></Field>)}
      {AMOUNTS.map(([name, label, hint]) => <Field key={name} label={label} hint={hint}><Input name={name} inputMode="decimal" defaultValue={liraText(Number(s[name]))} required /></Field>)}
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-3"><SubmitButton pendingText="…">حفظ القواعد</SubmitButton><Result state={state} /></div>
    </form>
  );
}
