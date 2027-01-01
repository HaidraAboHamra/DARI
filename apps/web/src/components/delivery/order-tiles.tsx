import { type ErrandType, ORDER_KIND, ORDER_KINDS, type OrderKind } from '@dari/contracts';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { BagIcon, BoxIcon, CarIcon, PaperIcon } from '@/components/ui/icons';

const ICON: Record<OrderKind, (p: ComponentProps<'svg'>) => ReactNode> = { buy_for_me: BagIcon, ride: CarIcon, citizen_to_citizen: BoxIcon, document: PaperIcon };
const TONE = {
  day: { tile: 'card border-2 border-transparent text-navy aria-[current]:border-gold aria-[current]:bg-champagne/25', icon: 'text-gold-deep', hint: 'text-muted' },
  night: { tile: 'rounded-2xl border border-champagne/30 bg-white/10 transition hover:bg-white/15', icon: 'text-champagne', hint: 'text-ivory/70' },
};

/** The four things one can ask for. `chosen` is what this page is about; `onPick` switches errands without losing what was typed. */
export function OrderTiles({ tone = 'day', chosen, onPick }: { tone?: keyof typeof TONE; chosen?: OrderKind; onPick?(errand: ErrandType): void }) {
  const c = TONE[tone];
  const cls = `flex size-full min-h-16 items-center gap-3 p-3 text-start active:scale-[.98] sm:min-h-28 sm:flex-col sm:justify-center sm:gap-1 sm:text-center ${c.tile}`;
  return (
    <ul aria-label="ماذا تريد" className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
      {ORDER_KINDS.map((kind) => {
        const { label, hint, href } = ORDER_KIND[kind];
        const Icon = ICON[kind];
        const current = chosen === kind || undefined;
        const inside = (
          <>
            <Icon className={`size-8 shrink-0 ${c.icon}`} />
            <span className="min-w-0">
              <span className="block font-bold">{label}</span>
              <span className={`block text-xs ${c.hint}`}>{hint}</span>
            </span>
          </>
        );
        return (
          <li key={kind}>
            {onPick && kind !== 'ride' ? (
              <button type="button" aria-current={current} onClick={() => onPick(kind)} className={cls}>{inside}</button>
            ) : (
              <Link href={href} aria-current={current} className={cls}>{inside}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
