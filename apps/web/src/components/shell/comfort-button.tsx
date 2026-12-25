'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { type Comfort, COMFORT_KEY, DEFAULT_COMFORT, parseComfort, type TextSize, type Theme } from '@/lib/comfort';
import { MoonIcon } from '@/components/ui/icons';

const THEMES: [Theme, string][] = [
  ['auto', 'تلقائي'],
  ['light', 'فاتح'],
  ['dark', 'داكن'],
];
const SIZES: [TextSize, string][] = [
  ['normal', 'عادي'],
  ['large', 'كبير'],
  ['xlarge', 'أكبر'],
];

function Choice<T extends string>({ title, options, value, onPick }: { title: string; options: [T, string][]; value: T; onPick(v: T): void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-navy">{title}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-sand/50 p-1">
        {options.map(([v, label]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)} className={`min-h-11 rounded-xl px-2 text-sm font-semibold ${v === value ? 'bg-navy text-champagne' : 'text-ink'}`}>
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** «راحة العين»: day or night colours and the text size, for everyone, signed in or not. */
export function ComfortButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState<Comfort>(DEFAULT_COMFORT);

  const open = () => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(COMFORT_KEY);
    } catch {
      // Storage is blocked: the choice still works until the page closes.
    }
    setValue(parseComfort(stored));
    dialog.current?.showModal();
  };
  const change = (next: Comfort) => {
    setValue(next);
    try {
      localStorage.setItem(COMFORT_KEY, JSON.stringify(next));
    } catch {
      // Not saved, but applied below.
    }
    window.dispatchEvent(new CustomEvent('dari-comfort', { detail: next }));
  };

  return (
    <>
      <button type="button" onClick={open} aria-label="راحة العين: الألوان وحجم الخط" className="grid h-[44px] w-[44px] shrink-0 place-items-center rounded-full text-navy hover:bg-sand/60">
        <MoonIcon className="h-6 w-6" />
      </button>
      <dialog
        ref={dialog}
        aria-label="راحة العين"
        // A tap outside the panel closes it.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto mb-0 w-full max-w-md rounded-t-3xl bg-white p-0 text-ink shadow-2xl backdrop:bg-black/50 sm:mb-auto sm:rounded-3xl"
      >
        <div className="flex flex-col gap-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <div>
            <h2 className="text-lg font-bold text-navy">راحة العين</h2>
            <p className="mt-1 text-sm text-muted">يُحفظ اختيارك على هذا الجهاز. «تلقائي» يتبع إعداد هاتفك.</p>
          </div>
          <Choice title="الألوان" options={THEMES} value={value.theme} onPick={(theme) => change({ ...value, theme })} />
          <Choice title="حجم الخط" options={SIZES} value={value.text} onPick={(text) => change({ ...value, text })} />
          <Button variant="secondary" onClick={() => dialog.current?.close()}>
            تم
          </Button>
        </div>
      </dialog>
    </>
  );
}
