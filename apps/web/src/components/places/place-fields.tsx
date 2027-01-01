'use client';

import type { MapLayerInfo } from '@dari/contracts';
import { Field, Input, Select } from '@/components/ui/primitives';
import type { PlaceDraft } from '@/lib/place-form';
import { HoursEditor } from './hours-editor';
import { PinPicker } from './pin-picker';
import { localPhone } from '@/lib/format';

/** The fields of a place, the same for a visitor's suggestion and the manager's form. */
export function PlaceFields({ place, layers, errors, prefix = '' }: { place: PlaceDraft; layers: MapLayerInfo[]; errors?: Record<string, string>; /** Where the API nests them: `proposal.` or `place.`. */ prefix?: string }) {
  const e = (key: string) => errors?.[prefix + key];
  return (
    <>
      <Field label="اسم المكان" error={e('name')}>
        <Input name="name" required minLength={2} maxLength={120} defaultValue={place.name} />
      </Field>
      <Field label="النوع" error={e('layer')}>
        <Select name="layer" required defaultValue={place.layer}>
          <option value="" disabled>
            اختر النوع
          </option>
          {layers.map((l) => (
            <option key={l.slug} value={l.slug}>
              {l.nameAr}
            </option>
          ))}
        </Select>
      </Field>
      <PinPicker initial={place.lat !== null && place.lng !== null ? { lat: place.lat, lng: place.lng } : null} error={e('lat') ?? e('lng')} />
      <Field label="كيف نصل إليه؟" hint="مثال: جنب البلدية، مقابل المدرسة" error={e('addressHint')}>
        <Input name="addressHint" maxLength={200} defaultValue={place.addressHint ?? ''} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="الهاتف" error={e('phone')}>
          <Input name="phone" type="tel" dir="ltr" autoComplete="off" defaultValue={localPhone(place.phone ?? '')} />
        </Field>
        <Field label="واتساب" error={e('whatsapp')}>
          <Input name="whatsapp" type="tel" dir="ltr" autoComplete="off" defaultValue={localPhone(place.whatsapp ?? '')} />
        </Field>
      </div>
      <HoursEditor initial={place.openingHours} error={e('openingHours')} />
    </>
  );
}
