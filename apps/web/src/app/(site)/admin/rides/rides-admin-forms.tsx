'use client';

import { liraText, type RideSettings, VEHICLE_LABEL, VEHICLE_TYPES } from '@dari/contracts';
import { useActionState } from 'react';
import { cancelRide, reviewDriver, saveRideSettings } from '@/actions/rides';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

function Result({ state }: { state: { ok?: boolean; message?: string | null; error?: string | null } }) {
  return state.ok ? (state.message ? <p className="text-sm font-semibold text-success">{state.message}</p> : null) : <FormError message={state.error} />;
}

export function ReviewDriver({ userId, status }: { userId: string; status: 'pending' | 'approved' | 'suspended' | 'rejected' }) {
  const [approved, approve] = useActionState(reviewDriver.bind(null, userId, 'approved'), {});
  const [stopped, stop] = useActionState(reviewDriver.bind(null, userId, status === 'pending' ? 'rejected' : 'suspended'), {});
  return (
    <div className="flex flex-wrap items-end gap-2">
      {status !== 'approved' && (
        <form action={approve}>
          <SubmitButton pendingText="…">{status === 'pending' ? 'اعتماد السائق' : 'إعادة التفعيل'}</SubmitButton>
        </form>
      )}
      {(status === 'pending' || status === 'approved') && (
        <form action={stop} className="flex items-end gap-2">
          <Input name="note" placeholder="السبب (يصل للسائق)" className="w-48" />
          <SubmitButton pendingText="…" variant="ghost">{status === 'pending' ? 'رفض' : 'إيقاف'}</SubmitButton>
        </form>
      )}
      <Result state={approved.error ? approved : stopped} />
    </div>
  );
}

export function CancelRide({ id }: { id: string }) {
  const [state, action] = useActionState(cancelRide.bind(null, id), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="w-56"><Input name="reason" placeholder="سبب الإلغاء" required minLength={2} /></div>
      <SubmitButton pendingText="…" variant="danger">إلغاء المشوار</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function RideSettingsForm({ settings }: { settings: RideSettings }) {
  const [state, action] = useActionState(saveRideSettings.bind(null, settings), {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {VEHICLE_TYPES.map((t) => {
        const v = settings.vehicles[t];
        return (
          <fieldset key={t} className="grid grid-cols-1 gap-3 rounded-2xl border border-sand p-3 sm:grid-cols-6 sm:items-end">
            <label className="flex min-h-11 items-center gap-2 font-semibold text-navy">
              <input type="checkbox" name={`${t}.enabled`} defaultChecked={v.enabled} className="size-5 accent-gold" />
              {VEHICLE_LABEL[t]}
            </label>
            <Field label="فتح العداد"><Input name={`${t}.base`} inputMode="decimal" defaultValue={liraText(v.base)} /></Field>
            <Field label="لكل كم"><Input name={`${t}.perKm`} inputMode="decimal" defaultValue={liraText(v.perKm)} /></Field>
            <Field label="لكل دقيقة"><Input name={`${t}.perMinute`} inputMode="decimal" defaultValue={liraText(v.perMinute)} /></Field>
            <Field label="أقل أجرة"><Input name={`${t}.minFare`} inputMode="decimal" defaultValue={liraText(v.minFare)} /></Field>
            <Field label="عمولة داري %"><Input name={`${t}.commission`} inputMode="decimal" defaultValue={v.commissionBps / 100} /></Field>
          </fieldset>
        );
      })}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="تقريب الأجرة لأقرب (ل.س)"><Input name="roundTo" inputMode="decimal" defaultValue={liraText(settings.roundTo)} /></Field>
        <Field label="حد العمولة المؤجلة لكل سائق (ل.س)" hint="كم يمكن أن تتراكم عمولات المشاوير النقدية قبل أن يشحن السائق"><Input name="driverCreditLimit" inputMode="decimal" defaultValue={liraText(settings.driverCreditLimit)} /></Field>
      </div>
      <fieldset className="grid grid-cols-1 gap-3 rounded-2xl border border-sand p-3 sm:grid-cols-3">
        <legend className="px-1 font-semibold text-navy">اشتراكات السائقين (عمولة أقل وأولوية بالمشاوير)</legend>
        {settings.plans.map((p) => (
          <div key={p.id} className="grid grid-cols-2 gap-2">
            <Field label={`${p.label}: السعر`}><Input name={`plan.${p.id}.price`} inputMode="decimal" defaultValue={liraText(p.price)} /></Field>
            <Field label="العمولة %"><Input name={`plan.${p.id}.commission`} inputMode="decimal" defaultValue={p.commissionBps / 100} /></Field>
          </div>
        ))}
      </fieldset>
      <div className="flex items-center gap-3"><SubmitButton pendingText="…">حفظ التسعير</SubmitButton><Result state={state} /></div>
    </form>
  );
}
