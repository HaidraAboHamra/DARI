import { money, number } from '@/lib/format';

export interface Point {
  label: string;
  value: number;
}

const fmt = (v: number, kind: 'money' | 'number') => (kind === 'money' ? money(v) : number(v));

/**
 * Daily bars in plain SVG (no chart library, renders on the server). Long periods are folded
 * into weeks so a year stays readable.
 */
export function BarChart({ data, kind = 'number', label }: { data: Point[]; kind?: 'money' | 'number'; label: string }) {
  const bucket = data.length > 120 ? 7 : data.length > 45 ? 2 : 1;
  const points: Point[] = [];
  for (let i = 0; i < data.length; i += bucket) {
    const slice = data.slice(i, i + bucket);
    points.push({ label: slice.length > 1 ? `${slice[0]!.label} – ${slice.at(-1)!.label}` : slice[0]!.label, value: slice.reduce((s, p) => s + p.value, 0) });
  }
  const max = Math.max(1, ...points.map((p) => p.value));
  const total = data.reduce((s, p) => s + p.value, 0);
  const w = 100 / points.length;
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-navy">{label}</span>
        <span className="font-display text-lg font-bold tabular-nums text-navy">{fmt(total, kind)}</span>
      </figcaption>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-32 w-full" role="img" aria-label={`${label}: ${fmt(total, kind)}`}>
        <line x1="0" y1="39.8" x2="100" y2="39.8" className="stroke-sand" strokeWidth="0.4" />
        {points.map((p, i) => {
          const h = (p.value / max) * 38;
          return (
            <rect key={p.label} x={i * w + w * 0.15} y={40 - h} width={w * 0.7} height={Math.max(h, p.value ? 0.6 : 0)} rx={Math.min(0.8, w * 0.2)} className="fill-gold hover:fill-navy">
              <title>{`${p.label}: ${fmt(p.value, kind)}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex justify-between text-[11px] text-muted" dir="ltr">
        <span>{data[0]?.label}</span>
        <span>{data.at(-1)?.label}</span>
      </div>
    </figure>
  );
}

/** Horizontal share bars (by vertical, cancellation reasons…). */
export function ShareBars({ rows, kind = 'number' }: { rows: Point[]; kind?: 'money' | 'number' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label} className="flex flex-col gap-1">
          <div className="flex justify-between gap-2 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="font-semibold tabular-nums">{fmt(r.value, kind)}</span>
          </div>
          <div className="h-2 rounded-full bg-sand/60">
            <div className="h-2 rounded-full bg-gold" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Change against the previous period, coloured by whether up is good. */
export function Delta({ now, before, upIsGood = true }: { now: number; before: number; upIsGood?: boolean }) {
  if (!before && !now) return <span className="text-xs text-muted">—</span>;
  if (!before) return <span className="text-xs font-semibold text-success">جديد</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span className="text-xs text-muted">ثابت</span>;
  const good = pct > 0 === upIsGood;
  return (
    <span className={`text-xs font-bold tabular-nums ${good ? 'text-success' : 'text-danger'}`} dir="ltr">
      {pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%
    </span>
  );
}
