'use client';

import { VEHICLE_LABEL, VEHICLE_TYPES } from '@dari/contracts';
import { useActionState } from 'react';
import { applyAsDriver } from '@/actions/rides';
import { ImageUploader } from '@/components/media/image-uploader';
import { RIDE_GLYPH } from '@/components/rides/vehicle';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

/** The licence and the car's papers are seen in person: nothing private is uploaded here. */
export function JoinForm({ again }: { again: boolean }) {
  const [state, action] = useActionState(applyAsDriver, {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="card flex flex-col gap-4 p-5">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-navy">ماذا تقود؟</legend>
        <div className="grid grid-cols-2 gap-2">
          {VEHICLE_TYPES.map((v) => (
            <label key={v} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-sand px-3 has-checked:border-gold has-checked:bg-champagne/30">
              <input type="radio" name="vehicleType" value={v} defaultChecked={v === 'car'} className="size-5 accent-gold" />
              <span aria-hidden="true">{RIDE_GLYPH[v]}</span> {VEHICLE_LABEL[v]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="الشركة" error={e.make}><Input name="make" required maxLength={40} placeholder="كيا" /></Field>
        <Field label="الطراز" error={e.model}><Input name="model" required maxLength={40} placeholder="ريو" /></Field>
        <Field label="اللون" error={e.color}><Input name="color" required maxLength={30} placeholder="أبيض" /></Field>
        <Field label="رقم اللوحة" error={e.plate}><Input name="plate" required minLength={3} maxLength={20} dir="ltr" /></Field>
      </div>
      <div>
        <ImageUploader name="photoUrl" max={1} label="صورة السيارة" />
        <p className="mt-1 text-xs text-muted">صورة من الأمام تظهر فيها اللوحة: يراها الراكب ليعرف سيارتك.</p>
      </div>
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الإرسال…">{again ? 'أرسل الطلب من جديد' : 'أرسل طلب الانضمام'}</SubmitButton>
      <p className="text-sm text-muted">يتصل بك فريق داري ليرى رخصتك وأوراق السيارة. لا ترفع صورها هنا.</p>
    </form>
  );
}
