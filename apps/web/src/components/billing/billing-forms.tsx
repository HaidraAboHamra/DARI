'use client';

import {
  liraText,
  MERCHANT_SERVICE_INFO,
  MERCHANT_SERVICES,
  type MerchantService,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  priceFor,
  type ProductPrice,
} from '@dari/contracts';
import { useActionState, useState } from 'react';
import {
  activateAddon,
  approveSubscriptionRequest,
  declineSubscriptionRequest,
  type RequestItem,
  requestSubscription,
  startTrial,
} from '@/actions/billing';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import type { ActionState } from '@/lib/action-result';
import { money } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

function Result({ state }: { state: ActionState }) {
  return state.ok ? (
    <p role="status" className="text-sm font-semibold text-success">
      {state.message}
    </p>
  ) : (
    <FormError message={state.error} />
  );
}

function PaymentInputs({ suggested }: { suggested?: number }) {
  const [key] = useState(requestKey);
  return (
    <>
      <input type="hidden" name="idempotencyKey" value={key} />
      <Field
        label={
          suggested !== undefined
            ? `المبلغ المدفوع (المقترح ${money(suggested)})`
            : 'المبلغ المدفوع'
        }
      >
        <Input name="amount" inputMode="decimal" defaultValue={liraText(suggested)} required />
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
    </>
  );
}

const MONTHS = [1, 3, 6, 12] as const;

/** Merchant: one item (plan, service or bundle) with a period picker priced from the catalogue. */
export function RequestForm({
  businessId,
  item,
  price,
  label,
  disabled,
}: {
  businessId: string;
  item: RequestItem;
  price: ProductPrice;
  label: string;
  disabled?: boolean;
}) {
  const [state, action] = useActionState(requestSubscription.bind(null, businessId, item), {});
  if (state.ok) return <Result state={state} />;
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <Field label="المدة">
        <Select name="months" defaultValue="1">
          {MONTHS.map((m) => {
            const off = m === 12 ? price.annualDiscount : m === 3 ? price.quarterlyDiscount : 0;
            return (
              <option key={m} value={m}>
                {m === 12 ? 'سنة' : `${m} شهر`} — {money(priceFor(price, m))}{off ? ` (وفّر ${off}%)` : ''}
              </option>
            );
          })}
        </Select>
      </Field>
      <SubmitButton size="sm" disabled={disabled}>
        {disabled ? 'بانتظار التفعيل' : label}
      </SubmitButton>
      <Result state={state} />
    </form>
  );
}

/** Merchant: start a service's free trial — no payment, once per service. */
export function TrialButton({ businessId, service, days }: { businessId: string; service: MerchantService; days: number }) {
  const [state, action] = useActionState(() => startTrial(businessId, service), {});
  if (state.ok) return <Result state={state} />;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <SubmitButton size="sm" variant="secondary">
        جرّبها مجاناً {days} أيام
      </SubmitButton>
      <Result state={state} />
    </form>
  );
}

/** Staff: approve with the payment, or decline with a reason the merchant sees. */
export function DecideRequest({ requestId, suggested }: { requestId: string; suggested: number }) {
  const [mode, setMode] = useState<'idle' | 'approve' | 'decline'>('idle');
  const [approveState, approve] = useActionState(
    approveSubscriptionRequest.bind(null, requestId),
    {},
  );
  const [declineState, decline] = useActionState(
    declineSubscriptionRequest.bind(null, requestId),
    {},
  );
  if (approveState.ok) return <Result state={approveState} />;
  if (declineState.ok) return <Result state={declineState} />;
  if (mode === 'approve')
    return (
      <form action={approve} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <PaymentInputs suggested={suggested} />
        <div className="flex gap-2 sm:col-span-3">
          <SubmitButton size="sm">تأكيد الاستلام والتفعيل</SubmitButton>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode('idle')}>
            إلغاء
          </Button>
        </div>
        <Result state={approveState} />
      </form>
    );
  if (mode === 'decline')
    return (
      <form action={decline} className="flex flex-wrap items-end gap-2">
        <Field label="سبب الرفض (يصل للتاجر)">
          <Input name="note" required minLength={2} maxLength={500} />
        </Field>
        <SubmitButton size="sm" variant="danger">
          إرسال
        </SubmitButton>
        <Button type="button" size="sm" variant="ghost" onClick={() => setMode('idle')}>
          إلغاء
        </Button>
        <Result state={declineState} />
      </form>
    );
  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" onClick={() => setMode('approve')}>
        تفعيل بعد الدفع
      </Button>
      <Button type="button" size="sm" variant="secondary" onClick={() => setMode('decline')}>
        رفض
      </Button>
    </div>
  );
}

export function AddonForm({ businesses }: { businesses: { id: string; name: string }[] }) {
  const [state, action] = useActionState(activateAddon, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="المنشأة">
        <Select name="businessId">
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="الخدمة">
        <Select name="service">
          {MERCHANT_SERVICES.map((s) => (
            <option key={s} value={s}>
              {MERCHANT_SERVICE_INFO[s].nameAr} —{' '}
              {money(MERCHANT_SERVICE_INFO[s].addonMonthlyPrice)}/شهر
            </option>
          ))}
        </Select>
      </Field>
      <Field label="المدة (أشهر)">
        <Input name="months" type="number" min={1} max={24} defaultValue={1} />
      </Field>
      <PaymentInputs />
      <SubmitButton>تفعيل الخدمة</SubmitButton>
      <Result state={state} />
    </form>
  );
}
