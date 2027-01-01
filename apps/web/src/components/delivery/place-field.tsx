'use client';

import { ADDRESS_NAMES, draftOf, hasText, type PlaceDraft, placeOf, type SavedAddress } from '@dari/contracts';
import dynamic from 'next/dynamic';
import { useEffect, useState, useTransition } from 'react';
import { saveAddress } from '@/actions/addresses';
import type { Spot } from '@/app/api/spots/route';
import { Button } from '@/components/ui/button';
import { ClockIcon, MapIcon, PinIcon } from '@/components/ui/icons';
import { Field, Input } from '@/components/ui/primitives';
import { useLocate } from '@/lib/use-locate';
import { localPhone } from '@/lib/format';

const PinMap = dynamic(() => import('@/components/places/pin-map'), { ssr: false, loading: () => <p className="grid h-full place-items-center text-sm text-muted">نحمّل الخريطة…</p> });
const TYPING_MS = 250;

const chip = 'inline-flex min-h-10 items-center rounded-full border border-sand bg-white px-4 text-sm font-semibold text-navy hover:border-gold aria-pressed:border-gold aria-pressed:bg-champagne/40';

interface Props {
  label: string;
  placeholder: string;
  value: PlaceDraft;
  onChange(value: PlaceDraft): void;
  addresses?: SavedAddress[];
  /** Where this person went before. */
  recent?: PlaceDraft[];
  /** A name alone is not enough: the place must be on the map. */
  onMap?: boolean;
  /** Starts from where the phone is, when the visitor already allowed that. */
  here?: boolean;
  /** Given when this page can keep a new address. */
  onSaved?(addresses: SavedAddress[]): void;
  /** What the number at this place is for; no number is asked for without it. */
  phoneLabel?: string;
}

/** Somewhere in the city: a saved address, a name people know, the phone's position, or a pin on the map. */
export function PlaceField({ label, placeholder, value, onChange, addresses = [], recent = [], onMap = false, here = false, onSaved, phoneLabel }: Props) {
  const [typed, setTyped] = useState('');
  const [spots, setSpots] = useState<Spot[]>([]);
  const [map, setMap] = useState<'closed' | 'open' | 'failed'>('closed');
  const [saving, startSaving] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);
  const { state: gps, locate } = useLocate((location, asked) => {
    // Whoever started typing a place meant that place.
    if (asked || !hasText(value)) onChange({ ...value, location });
  }, here && !value.location);

  useEffect(() => {
    if (typed.trim().length < 2) return setSpots([]);
    const call = new AbortController();
    const timer = setTimeout(() => {
      void fetch('/api/spots', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q: typed }), signal: call.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then(setSpots)
        .catch(() => undefined);
    }, TYPING_MS);
    return () => {
      clearTimeout(timer);
      call.abort();
    };
  }, [typed]);

  const pick = (next: PlaceDraft) => {
    setTyped('');
    onChange(next);
  };
  const keep = (name: string) =>
    startSaving(async () => {
      const out = await saveAddress(null, { label: name, place: placeOf(value) });
      setSaveError(out.error ?? null);
      if (out.data) onSaved?.(out.data);
    });
  const known = addresses.some((a) => a.place.text === value.text.trim());
  const freeNames = ADDRESS_NAMES.filter((n) => !addresses.some((a) => a.label === n));

  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5">
      <legend className="mb-1.5 text-sm font-semibold text-navy">{label}</legend>
      {addresses.length + recent.length > 0 && (
        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
          {addresses.map((a) => (
            <button key={a.id} type="button" className={`${chip} shrink-0`} aria-pressed={a.place.text === value.text} onClick={() => pick(draftOf(a.place))}>
              {a.label}
            </button>
          ))}
          {recent.map((r) => (
            <button key={r.text} type="button" className={`${chip} max-w-52 shrink-0 gap-1.5`} aria-pressed={r.text === value.text} onClick={() => pick(r)}>
              <ClockIcon className="size-4 shrink-0 text-muted" /> <span className="truncate">{r.text}</span>
            </button>
          ))}
        </div>
      )}
      <div className="relative">
        <Input
          aria-label={label}
          autoComplete="off"
          placeholder={placeholder}
          maxLength={300}
          value={value.text}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange({ ...value, text: e.target.value });
          }}
          onBlur={() => setTimeout(() => setTyped(''), 200)}
        />
        {spots.length > 0 && (
          <ul aria-label="أماكن بهذا الاسم" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-sand bg-white shadow-lg">
            {spots.map((s, i) => (
              <li key={i}>
                <button type="button" className="flex min-h-12 w-full flex-col items-start justify-center px-4 py-2 text-start hover:bg-ivory" onClick={() => pick({ text: s.hint ? `${s.name}، ${s.hint}` : s.name, location: s.location, phone: value.phone || localPhone(s.phone ?? '') })}>
                  <span className="font-semibold text-navy">{s.name}</span>
                  {s.hint && <span className="text-xs text-muted">{s.hint}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${chip} gap-1.5`} onClick={locate} disabled={gps === 'asking'}>
          <PinIcon className="size-4 text-gold-deep" /> {gps === 'asking' ? 'نحدد موقعك…' : 'موقعي الآن'}
        </button>
        {map !== 'failed' && (
          <button type="button" className={`${chip} gap-1.5`} aria-expanded={map === 'open'} onClick={() => setMap(map === 'open' ? 'closed' : 'open')}>
            <MapIcon className="size-4 text-gold-deep" /> {map === 'open' ? 'إغلاق الخريطة' : 'على الخريطة'}
          </button>
        )}
      </div>
      {map === 'open' && (
        <div className="relative h-64 overflow-hidden rounded-2xl border border-sand bg-ivory">
          <PinMap point={value.location} onChange={(location) => onChange({ ...value, location })} onFail={() => setMap('failed')} />
        </div>
      )}
      <p role="status" className="text-sm">
        {gps === 'failed' ? (
          <span className="text-danger">تعذّر تحديد موقعك. {map === 'failed' ? 'اكتب العنوان بوضوح.' : 'ضع الدبوس على الخريطة.'}</span>
        ) : map === 'failed' ? (
          <span className="text-muted">تعذّر عرض الخريطة. اكتب العنوان بوضوح.</span>
        ) : value.location ? (
          <span className="text-success">
            موقعه محدّد على الخريطة ✓{' '}
            <button type="button" className="min-h-9 px-2 text-muted underline" onClick={() => onChange({ ...value, location: null })}>إزالة</button>
          </span>
        ) : map === 'open' ? (
          <span className="text-muted">اضغط على المكان لوضع الدبوس.</span>
        ) : (
          onMap && hasText(value) && <span className="text-gold-deep">اختر اسماً من القائمة، أو ضع الدبوس على الخريطة ليعرف السائق المكان.</span>
        )}
      </p>

      {phoneLabel && (
        <Field label={phoneLabel}>
          <Input type="tel" inputMode="tel" dir="ltr" autoComplete="off" placeholder="09XX XXX XXX" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
        </Field>
      )}
      {onSaved && hasText(value) && !known && freeNames.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          احفظه باسم
          {freeNames.map((n) => (
            <Button key={n} type="button" variant="ghost" size="sm" className="!px-3 underline" disabled={saving} onClick={() => keep(n)}>{n}</Button>
          ))}
        </div>
      )}
      {saveError && <p className="text-sm text-danger">{saveError}</p>}
    </fieldset>
  );
}
