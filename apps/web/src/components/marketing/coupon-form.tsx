'use client';

import type { CouponKind } from '@dari/contracts';
import { useActionState, useState } from 'react';
import { createCoupon } from '@/actions/marketing';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

const KINDS: [CouponKind, string][] = [['percent', 'نسبة من السعر ٪'], ['amount', 'مبلغ ثابت'], ['free_delivery', 'توصيل مجاني']];

/** `businessId` null makes one of Dari's own codes: it works in every shop and Dari pays for it. */
export function CouponForm({ businessId }: { businessId: string | null }) {
  const [state, action] = useActionState(createCoupon.bind(null, businessId), {});
  const [kind, setKind] = useState<CouponKind>('percent');
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Field label="الكود" error={e.code}><Input name="code" required dir="ltr" placeholder="FRIDAY10" className="font-mono uppercase" /></Field>
      <Field label="الوصف كما يراه الزبون" error={e.title}><Input name="title" required placeholder="خصم الجمعة" /></Field>
      <Field label="ماذا يعطي">
        <Select name="kind" value={kind} onChange={(ev) => setKind(ev.target.value as CouponKind)}>{KINDS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Select>
      </Field>
      {kind !== 'free_delivery' && <Field label={kind === 'percent' ? 'النسبة (٪)' : 'المبلغ (ل.س)'} error={e.value}><Input name="value" inputMode="decimal" required /></Field>}
      {kind !== 'amount' && <Field label={kind === 'percent' ? 'أعلى خصم (ل.س)' : 'أعلى ما يُدفع عن التوصيل (ل.س)'} hint="فارغ = بلا حد"><Input name="maxDiscount" inputMode="decimal" /></Field>}
      <Field label="للطلبات من (ل.س)"><Input name="minOrder" inputMode="decimal" defaultValue="0" /></Field>
      <Field label="عدد الاستخدامات كلها" hint="فارغ = غير محدود"><Input name="maxUses" inputMode="numeric" /></Field>
      <Field label="مرات الزبون الواحد" hint="فارغ = غير محدود"><Input name="perUser" inputMode="numeric" defaultValue={businessId ? '' : '1'} /></Field>
      <Field label="صالح لمدة (يوم)" hint="فارغ = بلا انتهاء"><Input name="days" inputMode="numeric" /></Field>
      <div className="flex flex-wrap gap-x-6 sm:col-span-3">
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-navy"><input type="checkbox" name="firstOrder" className="size-5 accent-[#C9A24B]" /> للطلب الأول فقط</label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-navy"><input type="checkbox" name="isPublic" defaultChecked className="size-5 accent-[#C9A24B]" /> يظهر للجميع في داري</label>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton pendingText="…">إنشاء الكود</SubmitButton>
        {state.ok ? <span role="status" className="text-sm font-semibold text-success">{state.message}</span> : <FormError message={state.error} />}
      </div>
    </form>
  );
}
