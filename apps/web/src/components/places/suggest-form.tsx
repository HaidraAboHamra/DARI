'use client';

import { type MapLayerInfo, MAX_SUGGESTION_PHOTOS } from '@dari/contracts';
import { useState } from 'react';
import { sendSuggestion } from '@/actions/places';
import { ImageUploader } from '@/components/media/image-uploader';
import { Button, buttonClass, ButtonLink } from '@/components/ui/button';
import { Field, FormError, Textarea } from '@/components/ui/primitives';
import type { PlaceDraft } from '@/lib/place-form';
import { PlaceFields } from './place-fields';
import { useKeptForm } from './use-kept-form';

/** «أضف مكاناً», or «صحّح معلومة» when `placeId` is given. */
export function SuggestForm({ clientKey, place, placeId, layers }: { clientKey: string; place: PlaceDraft; placeId?: string; layers: MapLayerInfo[] }) {
  const { state, pending, onSubmit } = useKeptForm(sendSuggestion);
  const [gone, setGone] = useState(false);

  if (state.ok)
    return (
      <div className="card flex flex-col items-center gap-4 px-6 py-10 text-center" role="status">
        <p className="text-xl font-bold text-navy">وصلنا اقتراحك، شكراً لك</p>
        <p className="max-w-sm text-muted">يراجعه مدير الخريطة قبل أن يظهر للناس، ويصلك إشعار بالنتيجة.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonLink href="/city-map">ارجع إلى الخريطة</ButtonLink>
          {/* A full load: a new form needs a new key. */}
          <a href="/city-map/suggest" className={buttonClass('secondary')}>
            أضف مكاناً آخر
          </a>
        </div>
      </div>
    );

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-5 p-5">
      <input type="hidden" name="clientKey" value={clientKey} />
      {placeId && (
        <>
          <input type="hidden" name="placeId" value={placeId} />
          <input type="hidden" name="original" value={JSON.stringify(place)} />
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-navy">
            <input type="checkbox" name="gone" checked={gone} onChange={(e) => setGone(e.target.checked)} className="size-5 accent-gold" />
            هذا المكان لم يعد موجوداً
          </label>
        </>
      )}
      {!gone && <PlaceFields place={place} layers={layers} errors={state.fieldErrors} prefix="proposal." />}
      <Field label={placeId ? 'ما الخطأ؟' : 'ملاحظة للمدير'} hint="اختياري. لا تظهر للزوار." error={state.fieldErrors?.note}>
        <Textarea name="note" maxLength={400} />
      </Field>
      <ImageUploader name="photos" max={MAX_SUGGESTION_PHOTOS} />
      <p className="text-xs text-muted">الصور يراها المدير فقط ليتأكد من المعلومة.</p>
      <FormError message={state.error} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {pending ? 'نرسل…' : 'أرسل للمراجعة'}
      </Button>
    </form>
  );
}
