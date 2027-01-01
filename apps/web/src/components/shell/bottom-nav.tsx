import { BagIcon, HomeIcon, MapIcon, TruckIcon, UserIcon } from '@/components/ui/icons';
import { NavLink } from './nav-link';

const ITEMS = [
  { href: '/', label: 'الرئيسية', Icon: HomeIcon },
  { href: '/city-map', label: 'الخريطة', Icon: MapIcon },
  { href: '/delivery', label: 'اطلب', Icon: TruckIcon, main: true },
  { href: '/orders', label: 'طلباتي', Icon: BagIcon },
  { href: '/account', label: 'حسابي', Icon: UserIcon },
];

/** Thumb-reachable navigation on phones (hidden on desktop). «اطلب أي شيء» is the raised middle button. */
export function BottomNav() {
  return (
    <nav
      aria-label="التنقل السفلي"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-sand/80 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {ITEMS.map(({ href, label, Icon, main }) => (
          <li key={href}>
            <NavLink href={href} className="flex flex-col items-center gap-0.5 min-h-14 justify-center py-2 text-xs font-semibold text-muted" activeClassName="!text-navy [&_svg]:text-gold">
              {main ? (
                <span className="-mt-6 grid h-12 w-12 place-items-center rounded-full bg-gold text-navy shadow-lg ring-4 ring-[var(--background-color-white)] [&_svg]:!text-navy">
                  <Icon className="h-6 w-6" />
                </span>
              ) : (
                <Icon className="h-6 w-6" />
              )}
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
