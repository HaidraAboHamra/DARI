import type { PromoBanner, PromoPlacement } from '@dari/contracts';
import { apiOrNull } from '@/lib/api';

const TONE: Record<PromoBanner['tone'], string> = {
  navy: 'bg-navy text-ivory',
  gold: 'gold-gradient text-navy',
  ivory: 'bg-ivory text-navy ring-1 ring-sand',
};

/** In-app banners set by the admin (ads or Dari campaigns). Clicks go through /promo/:id to count them. */
export async function PromoStrip({ placement }: { placement: PromoPlacement }) {
  const promos = (await apiOrNull<PromoBanner[]>('/promos', { query: { placement } }).catch(() => null)) ?? [];
  if (!promos.length) return null;
  return (
    <section aria-label="عروض" className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4">
      {promos.map((p) => (
        <a
          key={p.id}
          href={p.href ? `/promo/${p.id}?to=${encodeURIComponent(p.href)}` : undefined}
          className={`relative flex min-h-28 w-[85%] max-w-md shrink-0 snap-start flex-col justify-end overflow-hidden rounded-[var(--radius-card)] p-5 sm:w-96 ${TONE[p.tone]}`}
        >
          {p.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.imageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-35" />
          )}
          <span className="relative font-display text-xl font-bold">{p.title}</span>
          {p.subtitle && <span className="relative text-sm opacity-80">{p.subtitle}</span>}
        </a>
      ))}
    </section>
  );
}
