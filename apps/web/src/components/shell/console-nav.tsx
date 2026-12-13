'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface ConsoleItem {
  href: string;
  label: string;
  /** Match only this exact path (the console home). */
  exact?: boolean;
}

export interface ConsoleGroup {
  label: string;
  items: ConsoleItem[];
}

function matches(pathname: string, item: ConsoleItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/**
 * Two-level console navigation: a handful of groups, then the pages of the active group.
 * Replaces a long row of a dozen tabs that nobody could scan on a phone.
 */
export function ConsoleNav({ groups, label = 'أقسام لوحة المتجر' }: { groups: ConsoleGroup[]; label?: string }) {
  const pathname = usePathname();
  const active = groups.find((g) => g.items.some((i) => matches(pathname, i))) ?? groups[0];

  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {groups.map((g) => {
          const on = g === active;
          return (
            <Link
              key={g.label}
              href={g.items[0]!.href}
              aria-current={on ? 'true' : undefined}
              className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-bold transition ${
                on ? 'bg-navy text-ivory shadow-sm' : 'bg-white text-navy ring-1 ring-sand hover:ring-gold'
              }`}
            >
              {g.label}
            </Link>
          );
        })}
      </div>
      {active && active.items.length > 1 && (() => {
        // The most specific page wins (المخزون › الصلاحية highlights only «الصلاحية»).
        const current = active.items.filter((i) => matches(pathname, i)).sort((a, b) => b.href.length - a.href.length)[0];
        return (
        <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-sand px-4">
          {active.items.map((i) => {
            const on = i === current;
            return (
              <Link
                key={i.href}
                href={i.href}
                aria-current={on ? 'page' : undefined}
                className={`shrink-0 border-b-2 px-4 py-3 text-sm font-semibold ${on ? 'border-gold text-navy' : 'border-transparent text-muted hover:text-navy'}`}
              >
                {i.label}
              </Link>
            );
          })}
        </div>
        );
      })()}
    </nav>
  );
}
