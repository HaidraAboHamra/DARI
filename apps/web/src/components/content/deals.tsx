import type { Coupon, Deal } from '@dari/contracts';
import Link from 'next/link';
import { ServiceGlyph } from '@/components/brand/service-icon';
import { couponText, money, number } from '@/lib/format';

/** Items sold below their usual price, side by side. */
export function DealStrip({ deals }: { deals: Deal[] }) {
  return (
    <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
      {deals.map(({ product: p, business: b }) => (
        <li key={p.id} className="w-40 shrink-0 snap-start sm:w-48">
          <Link href={`/b/${b.slug}`} className="card flex h-full flex-col overflow-hidden hover:shadow-lg">
            <span className="relative grid h-28 place-items-center bg-ivory sm:h-32">
              {p.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <ServiceGlyph vertical={b.vertical} className="size-12" />
              )}
              <b className="absolute start-2 top-2 rounded-full bg-[#b0432c] px-2.5 py-0.5 text-xs text-white">خصم {number(Math.round((1 - p.price / p.compareAt!) * 100))}٪</b>
            </span>
            <span className="flex flex-1 flex-col gap-0.5 p-3">
              <span className="line-clamp-2 text-sm font-bold text-navy">{p.name}</span>
              <span className="truncate text-xs text-muted">{b.name}</span>
              <span className="mt-auto pt-1 text-sm">
                <b className="text-gold-deep">{money(p.price)}</b> <s className="text-xs text-muted">{money(p.compareAt!)}</s>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Codes typed at the cart. */
export function CodeList({ codes, place }: { codes: Coupon[]; place: string }) {
  return (
    <ul className="flex flex-col gap-2">
      {codes.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-gold bg-champagne/20 p-4">
          <div>
            <p className="font-bold text-navy">{c.title}</p>
            <p className="text-sm text-muted">{[couponText(c), c.minOrder > 0 && `للطلبات من ${money(c.minOrder)}`, c.firstOrder && 'للطلب الأول', place].filter(Boolean).join(' · ')}</p>
          </div>
          <span className="select-all rounded-full bg-navy px-4 py-1.5 font-mono font-bold text-champagne" dir="ltr">{c.code}</span>
        </li>
      ))}
    </ul>
  );
}
