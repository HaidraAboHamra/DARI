import type { GuideRoute, MapLayers, PlacesSync } from '@dari/contracts';
import { CityGuide } from '@/components/map/guide/city-guide';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { config } from '@/lib/config';
import { shareMeta } from '@/lib/share';

export const metadata = shareMeta({
  title: 'خريطة سلمية',
  description: 'صيدليات سلمية ومعالمها ومحلاتها على خريطة واحدة: مفتوح الآن، والأقرب إليك.',
});
export const dynamic = 'force-dynamic';

type Search = Partial<Record<'place' | 'route' | 'layer', string | string[]>>;
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : null);

/** The city map. An API failure leaves the page up: it says so and offers a retry. */
export default async function MapPage({ searchParams }: { searchParams: Promise<Search> }) {
  const asked = await searchParams;
  const routeSlug = one(asked.route);
  const query = { city: config.city };
  const [places, live, route] = await Promise.all([
    api<PlacesSync>('/map/places', { query }).catch(() => null),
    api<MapLayers>('/map/layers', { query }).catch(() => null),
    routeSlug ? apiOrNull<GuideRoute>(`/guide/routes/${encodeURIComponent(routeSlug)}`).catch(() => null) : null,
  ]);
  return (
    <>
      <PageHeader title="خريطة سلمية" subtitle="صيدليات ومعالم وكل ما في المدينة">
        {places?.places.some((p) => p.guideSlug) && (
          <ButtonLink href="/guide" variant="secondary" size="sm">
            اكتشف سلمية
          </ButtonLink>
        )}
      </PageHeader>
      {/* A new link is a new map: the key drops what the last one had open. */}
      <CityGuide key={`${routeSlug}|${one(asked.place)}|${one(asked.layer)}`} places={places} live={live} place={one(asked.place)} layer={one(asked.layer)} route={route} routeMissing={!!routeSlug && !route} />
    </>
  );
}
