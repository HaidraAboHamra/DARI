'use client';

import type { GeoPoint } from '@dari/contracts';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

const PinMap = dynamic(() => import('./pin-map'), { ssr: false, loading: () => <p className="grid h-full place-items-center text-sm text-muted">نحمّل الخريطة…</p> });
/** About 10 cm: more digits only make noise. */
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const box = 'h-11 w-full rounded-2xl border border-sand bg-white px-3 text-sm text-ink';

/** Where the place is: tap or drag on the map, use the phone's position, or type the numbers. */
export function PinPicker({ initial, error }: { initial: GeoPoint | null; error?: string }) {
  const [text, setText] = useState({ lat: initial ? String(initial.lat) : '', lng: initial ? String(initial.lng) : '' });
  const [failed, setFailed] = useState(false);
  const [gps, setGps] = useState<'idle' | 'asking' | 'failed'>('idle');
  const lat = Number(text.lat);
  const lng = Number(text.lng);
  const point = text.lat && text.lng && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
  const set = (p: GeoPoint) => setText({ lat: String(round(p.lat)), lng: String(round(p.lng)) });

  const locate = () => {
    if (!('geolocation' in navigator)) return setGps('failed');
    setGps('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        set({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGps('idle');
      },
      () => setGps('failed'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold text-navy">الموقع على الخريطة</legend>
      {!failed && (
        <div className="relative h-72 overflow-hidden rounded-2xl border border-sand bg-ivory">
          <PinMap point={point} onChange={set} onFail={() => setFailed(true)} />
        </div>
      )}
      <p className="text-sm text-muted" role="status">
        {failed ? 'تعذّر عرض الخريطة. استخدم موقعك الحالي أو اكتب الإحداثيات.' : point ? 'اسحب الدبوس أو اضغط مكاناً آخر لتغييره.' : 'اضغط على مكانه في الخريطة لوضع الدبوس.'}
      </p>
      <div>
        <Button type="button" variant="secondary" onClick={locate} disabled={gps === 'asking'}>
          {gps === 'asking' ? 'نحدد موقعك…' : 'أنا في المكان الآن'}
        </Button>
      </div>
      {gps === 'failed' && <p className="text-sm text-danger">تعذّر تحديد موقعك. اسمح بالموقع من إعدادات المتصفح أو ضع الدبوس بيدك.</p>}
      <details open={failed || undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">كتابة الإحداثيات</summary>
        <div className="grid grid-cols-2 gap-2" dir="ltr">
          <input name="lat" inputMode="decimal" aria-label="خط العرض" placeholder="35.01" value={text.lat} onChange={(e) => setText({ ...text, lat: e.target.value })} className={box} />
          <input name="lng" inputMode="decimal" aria-label="خط الطول" placeholder="37.05" value={text.lng} onChange={(e) => setText({ ...text, lng: e.target.value })} className={box} />
        </div>
      </details>
      {error && <span className="text-xs font-medium text-danger">{error}</span>}
    </fieldset>
  );
}
