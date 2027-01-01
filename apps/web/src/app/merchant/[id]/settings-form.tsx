'use client';

import { type BusinessDetail, DELIVERY_PROVIDER_LABEL, DELIVERY_PROVIDERS, liraText } from '@dari/contracts';
import { useActionState } from 'react';
import { updateBusinessSettings } from '@/actions/merchant';
import { ImageUploader } from '@/components/media/image-uploader';
import { SubmitButton } from '@/components/ui/submit-button';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/primitives';
import { localPhone } from '@/lib/format';

export function SettingsForm({ business }: { business: BusinessDetail }) {
  const [state, action] = useActionState(updateBusinessSettings.bind(null, business.id), {});
  return (
    <form action={action} className="card grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
      <Field label="الهاتف"><Input name="phone" type="tel" dir="ltr" defaultValue={localPhone(business.phone ?? '')} /></Field>
      <Field label="رسم توصيل خاص (اتركه فارغاً لاعتماد رسم المدينة)">
        <Input name="deliveryFee" inputMode="decimal" defaultValue={liraText(business.ownDeliveryFee)} />
      </Field>
      <Field label="مدة التحضير (دقيقة) — تظهر للزبون كوقت التوصيل">
        <Input name="prepMinutes" inputMode="numeric" defaultValue={business.prepMinutes} />
      </Field>
      <Field label="الحد الأدنى للطلب (0 = بدون)">
        <Input name="minOrder" inputMode="decimal" defaultValue={liraText(business.minOrder)} />
      </Field>
      <Field label="من يوصل طلباتكم عادةً؟" hint="ويمكنكم تغييره لكل طلب على حدة">
        <Select name="deliveryBy" defaultValue={business.deliveryBy}>{DELIVERY_PROVIDERS.map((p) => <option key={p} value={p}>{DELIVERY_PROVIDER_LABEL[p]}</option>)}</Select>
      </Field>
      <Field label="توصيل مجاني للطلبات من (اتركه فارغاً لإيقافه)" hint="يدفع المحل أجرة التوصيل عن الزبون">
        <Input name="freeDeliveryOver" inputMode="decimal" defaultValue={liraText(business.freeDeliveryOver)} />
      </Field>
      <div className="sm:col-span-2"><Field label="العنوان"><Input name="address" defaultValue={business.address ?? ''} /></Field></div>
      <div className="sm:col-span-2"><Field label="الوصف"><Textarea name="description" defaultValue={business.description ?? ''} /></Field></div>
      <ImageUploader name="logoUrl" label="شعار المحل" max={1} initial={business.logoUrl ? [business.logoUrl] : []} />
      <ImageUploader name="coverUrl" label="صورة الغلاف" max={1} initial={business.coverUrl ? [business.coverUrl] : []} />
      <label className="flex items-center gap-3 sm:col-span-2">
        <input type="checkbox" name="acceptsOrders" defaultChecked={business.acceptsOrders} className="h-5 w-5 accent-[#C9A24B]" />
        <span className="font-medium">استقبال الطلبات عبر داري</span>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="جارٍ الحفظ…">حفظ</SubmitButton>
        {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
        <FormError message={state.error} />
      </div>
    </form>
  );
}
