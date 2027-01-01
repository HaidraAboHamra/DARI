'use client';

/** A choice between two or three things that fit side by side. */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [value: NoInfer<T>, label: string])[]; onChange(value: NoInfer<T>): void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-3xl bg-sand/60 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`min-h-11 rounded-[1.25rem] px-2 text-sm font-semibold ${value === v ? 'bg-white text-navy shadow' : 'text-muted'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
