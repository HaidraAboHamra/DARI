import { OVERVIEW_RANGE_LABEL, OVERVIEW_RANGES, type OverviewRange } from '@dari/contracts';
import Link from 'next/link';

export interface RangeParams {
  range?: string;
  from?: string;
  to?: string;
}

/** Query-string range (preset chips + custom dates); every chart and number on the page follows it. */
export function rangeQuery(p: RangeParams): Record<string, string> {
  if (p.from || p.to) return { ...(p.from && { from: p.from }), ...(p.to && { to: p.to }) };
  const range = (OVERVIEW_RANGES as readonly string[]).includes(p.range ?? '') ? (p.range as OverviewRange) : '30d';
  return { range };
}

export function RangePicker({ path, params }: { path: string; params: RangeParams }) {
  const q = rangeQuery(params);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {OVERVIEW_RANGES.map((r) => (
        <Link
          key={r}
          href={`${path}?range=${r}`}
          aria-current={q.range === r ? 'true' : undefined}
          className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${q.range === r ? 'bg-navy text-ivory' : 'bg-white ring-1 ring-sand hover:ring-gold'}`}
        >
          {OVERVIEW_RANGE_LABEL[r]}
        </Link>
      ))}
      <form action={path} className="flex max-w-full flex-wrap items-center gap-1.5 text-sm">
        <label className="sr-only" htmlFor="rf">من</label>
        <input id="rf" type="date" name="from" defaultValue={params.from} className="h-11 min-w-0 flex-1 rounded-full border border-sand bg-white px-3" />
        <span className="text-muted">←</span>
        <label className="sr-only" htmlFor="rt">إلى</label>
        <input id="rt" type="date" name="to" defaultValue={params.to} className="h-11 min-w-0 flex-1 rounded-full border border-sand bg-white px-3" />
        <button type="submit" className="h-11 rounded-full bg-white px-4 font-semibold ring-1 ring-sand hover:ring-gold">
          عرض
        </button>
      </form>
    </div>
  );
}
