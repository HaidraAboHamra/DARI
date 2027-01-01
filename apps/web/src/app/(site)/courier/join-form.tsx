'use client';

import { COURIER_VEHICLE_LABEL, COURIER_VEHICLES } from '@dari/contracts';
import { useActionState } from 'react';
import { applyAsCourier } from '@/actions/deliveries';
import { ImageUploader } from '@/components/media/image-uploader';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

/** Papers are checked in person: nothing private is uploaded here. */
export function JoinForm({ again }: { again: boolean }) {
  const [state, action] = useActionState(applyAsCourier, {});
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-navy">بماذا توصّل؟</legend>
        <div className="grid grid-cols-2 gap-2">
          {COURIER_VEHICLES.map((v) => (
            <label key={v} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-sand px-4 has-checked:border-gold has-checked:bg-champagne/30">
              <input type="radio" name="vehicle" value={v} defaultChecked={v === 'moto'} className="size-5 accent-gold" />
              {COURIER_VEHICLE_LABEL[v]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="رقم اللوحة" hint="إن كانت لمركبتك لوحة" error={state.fieldErrors?.plate}><Input name="plate" maxLength={20} dir="ltr" /></Field>
      <div>
        <ImageUploader name="photoUrl" max={1} />
        <p className="mt-1 text-xs text-muted">صورتك الشخصية: يراها الزبون ليعرف من سيأتيه.</p>
      </div>
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الإرسال…">{again ? 'أرسل الطلب من جديد' : 'أرسل طلب الانضمام'}</SubmitButton>
      <p className="text-sm text-muted">يتصل بك فريق داري لتأكيد رقمك والاطلاع على أوراقك. لا ترفع صورة هويتك هنا.</p>
    </form>
  );
}
