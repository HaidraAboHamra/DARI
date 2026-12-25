import type { MapLayers, PlacesSync } from '@dari/contracts';
import type { Metadata } from 'next';
import { CityGuide } from '@/components/map/guide/city-guide';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';

export const metadata: Metadata = {
  title: 'خريطة سلمية',
  description: 'صيدليات سلمية ومعالمها ومحلاتها على خريطة واحدة: مفتوح الآن، والأقرب إليك.',
};
export const dynamic = 'force-dynamic';

/** The city map. An API failure leaves the page up: it says so and offers a retry. */
export default async function MapPage() {
  const query = { city: config.city };
  const [places, live] = await Promise.all([api<PlacesSync>('/map/places', { query }).catch(() => null), api<MapLayers>('/map/layers', { query }).catch(() => null)]);
  return (
    <>
      <PageHeader title="خريطة سلمية" subtitle="صيدليات ومعالم وكل ما في المدينة" />
      <CityGuide places={places} live={live} />
    </>
  );
}
