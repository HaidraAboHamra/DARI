'use client';

import { liraText, type LoyaltySettings, PROMO_PLACEMENT_LABEL, PROMO_PLACEMENTS, type ReferralSettings } from '@dari/contracts';
import { useActionState } from 'react';
import { createPromo, saveReferralSettings } from '@/actions/growth';
import { saveLoyaltySettings } from '@/actions/loyalty';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

function Result({ state }: { state: { ok?: boolean; message?: string | null; error?: string | null } }) {
  return state.ok ? <p className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />;
}

const TONES = [
  { id: 'navy', label: 'كحلي' },
  { id: 'gold', label: 'ذهبي' },
  { id: 'ivory', label: 'عاجي' },
];

export function PromoForm() {
  const [state, action] = useActionState(createPromo, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="المكان"><Select name="placement">{PROMO_PLACEMENTS.map((p) => <option key={p} value={p}>{PROMO_PLACEMENT_LABEL[p]}</option>)}</Select></Field>
      <Field label="العنوان"><Input name="title" required minLength={2} maxLength={80} placeholder="خصم الافتتاح" /></Field>
      <Field label="سطر تحت العنوان"><Input name="subtitle" maxLength={160} placeholder="٢٠٪ على أول طلب" /></Field>
      <Field label="اللون"><Select name="tone">{TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
      <Field label="الرابط عند الضغط" hint="مثل /b/اسم-المتجر أو /food"><Input name="href" dir="ltr" placeholder="/food" /></Field>
      <Field label="صورة (رابط)"><Input name="imageUrl" type="url" dir="ltr" /></Field>
      <Field label="يبدأ"><Input name="startsAt" type="datetime-local" /></Field>
      <Field label="ينتهي"><Input name="endsAt" type="datetime-local" /></Field>
      <Field label="الترتيب" hint="الأصغر يظهر أولاً"><Input name="sort" inputMode="numeric" defaultValue="0" /></Field>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-3"><SubmitButton pendingText="…">نشر الإعلان</SubmitButton><Result state={state} /></div>
    </form>
  );
}

const Switch = ({ name, label, on }: { name: string; label: string; on: boolean }) => (
  <label className="flex min-h-11 items-center gap-2 font-bold text-navy sm:col-span-2 lg:col-span-4">
    <input type="checkbox" name={name} defaultChecked={on} className="size-5 accent-[#C9A24B]" /> {label}
  </label>
);

export function LoyaltyForm({ settings: { points, plus } }: { settings: LoyaltySettings }) {
  const [state, action] = useActionState(saveLoyaltySettings, {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Switch name="points" label="النقاط تعمل" on={points.enabled} />
      <Field label="نقطة عن كل (ل.س)" error={e['points.earnEvery']}><Input name="earnEvery" inputMode="decimal" required defaultValue={liraText(points.earnEvery)} /></Field>
      <Field label="قيمة النقطة (ل.س)" error={e['points.value']}><Input name="value" inputMode="decimal" required defaultValue={liraText(points.value)} /></Field>
      <Field label="أقل عدد للتحويل" error={e['points.minRedeem']}><Input name="minRedeem" inputMode="numeric" required defaultValue={points.minRedeem} /></Field>
      <Switch name="plus" label="اشتراك داري بلس متاح للشراء" on={plus.enabled} />
      <Field label="السعر (ل.س)" error={e['plus.price']}><Input name="price" inputMode="decimal" required defaultValue={liraText(plus.price)} /></Field>
      <Field label="المدة (يوم)" error={e['plus.days']}><Input name="days" inputMode="numeric" required defaultValue={plus.days} /></Field>
      <Field label="توصيل مجاني للطلبات من (ل.س)" error={e['plus.freeFrom']}><Input name="freeFrom" inputMode="decimal" required defaultValue={liraText(plus.freeFrom)} /></Field>
      <Field label="أعلى ما ندفعه عن التوصيلة (ل.س)" error={e['plus.maxPerOrder']}><Input name="maxPerOrder" inputMode="decimal" required defaultValue={liraText(plus.maxPerOrder)} /></Field>
      <Field label="نقاط المشترك مضروبة في" error={e['plus.pointsTimes']}><Input name="pointsTimes" inputMode="numeric" required defaultValue={plus.pointsTimes} /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4"><SubmitButton pendingText="…">حفظ</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function ReferralSettingsForm({ settings }: { settings: ReferralSettings }) {
  const [state, action] = useActionState(saveReferralSettings, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex items-center gap-2 text-sm font-semibold text-navy sm:col-span-2 lg:col-span-4">
        <input type="checkbox" name="enabled" defaultChecked={settings.enabled} className="size-4 accent-[#C9A24B]" /> البرنامج فعّال
      </label>
      <Field label="مكافأة الداعي (ل.س)"><Input name="inviterReward" inputMode="decimal" defaultValue={liraText(settings.inviterReward)} /></Field>
      <Field label="هدية المدعو (ل.س)"><Input name="inviteeReward" inputMode="decimal" defaultValue={liraText(settings.inviteeReward)} /></Field>
      <Field label="مهلة إدخال الرمز (يوم)"><Input name="redeemWithinDays" inputMode="numeric" defaultValue={settings.redeemWithinDays} /></Field>
      <Field label="أقصى مكافآت للشخص"><Input name="maxRewardsPerInviter" inputMode="numeric" defaultValue={settings.maxRewardsPerInviter} /></Field>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4"><SubmitButton pendingText="…">حفظ</SubmitButton><Result state={state} /></div>
    </form>
  );
}
