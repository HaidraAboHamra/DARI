'use client';

import { type DiningFloor, type DiningStation, layoutId, type VenueLayout } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { saveDiningSettings } from '@/actions/dining';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { number } from '@/lib/format';

/** The floor plan, the kitchen stations, which menu section cooks where, and QR ordering. */
export function DiningSettingsForm({ businessId, floor, layouts }: { businessId: string; floor: DiningFloor; layouts: VenueLayout[] }) {
  const [layout, setLayout] = useState(floor.settings.layoutId ?? '');
  const [stations, setStations] = useState<DiningStation[]>(floor.settings.stations);
  const [routes, setRoutes] = useState<Record<string, string>>(floor.settings.routes);
  const [qr, setQr] = useState(floor.settings.qrOrdering);
  const [state, setState] = useState<{ ok?: boolean; error?: string | null; message?: string | null }>({});
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const kept = Object.fromEntries(Object.entries(routes).filter(([, s]) => stations.some((x) => x.id === s)));
      setState(await saveDiningSettings(businessId, { layoutId: layout || null, stations, routes: kept, qrOrdering: qr }));
    });

  return (
    <div className="card flex flex-col gap-5 p-5">
      <Field label="مخطط الصالة" hint={layouts.length ? undefined : 'لا مخططات من نوع «صالة مطعم» بعد — أنشئ واحداً من «المخططات والمقاعد».'}>
        <Select value={layout} onChange={(e) => setLayout(e.target.value)}>
          <option value="">— اختر —</option>
          {layouts.map((l) => <option key={l.id} value={l.id}>{l.name} ({number(l.seats)} كرسي)</option>)}
        </Select>
      </Field>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-navy">محطات المطبخ (لكل محطة شاشتها)</span>
        {stations.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2">
            <Input aria-label="اسم المحطة" value={s.name} maxLength={30} onChange={(e) => setStations(stations.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            {stations.length > 1 && <button type="button" aria-label="حذف المحطة" onClick={() => setStations(stations.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-full text-lg text-danger hover:bg-danger/10">×</button>}
          </div>
        ))}
        {stations.length < 10 && (
          <button type="button" className="inline-flex min-h-10 items-center self-start text-sm font-semibold text-gold-deep" onClick={() => setStations([...stations, { id: layoutId('st'), name: 'محطة جديدة' }])}>+ محطة</button>
        )}
      </div>

      {floor.sections.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-navy">أين يُحضَّر كل قسم من المنيو</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {floor.sections.map((sec) => (
              <label key={sec} className="flex items-center justify-between gap-3 rounded-xl border border-sand p-2 text-sm">
                {sec}
                <Select value={routes[sec] ?? stations[0]!.id} onChange={(e) => setRoutes({ ...routes, [sec]: e.target.value })} className="w-40">
                  {stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted">الأقسام غير المحددة تذهب إلى «{stations[0]?.name}».</p>
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={qr} onChange={(e) => setQr(e.target.checked)} className="accent-gold" />
        الزبون يطلب بنفسه من QR الطاولة (يصل الطلب للمطبخ مباشرة). عند الإطفاء تعرض الصفحة المنيو وزر «اطلب النادل» فقط.
      </label>

      <div className="flex items-center gap-3">
        <Button disabled={pending || !stations.every((s) => s.name.trim())} onClick={save}>{pending ? 'جارٍ الحفظ…' : 'حفظ'}</Button>
        {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
      </div>
      <FormError message={state.error} />
    </div>
  );
}
