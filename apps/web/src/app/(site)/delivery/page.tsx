import { type BusinessDetail, type DeliveryTask, ERRAND_TEXT, ERRAND_TYPES, type ErrandQuote, type ErrandType, type Page, type PlaceDraft, type SavedAddress } from '@dari/contracts';
import { ErrandList } from '@/components/delivery/errand-list';
import { OrderTiles } from '@/components/delivery/order-tiles';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { config } from '@/lib/config';
import { currentUser } from '@/lib/session';
import { shareMeta } from '@/lib/share';
import { ErrandForm } from './errand-form';

export const metadata = shareMeta({ title: 'اطلب أي شيء', description: 'مندوب داري يشتري لك من أي محل في سلمية، أو ينقل غرضك وأوراقك من باب إلى باب.' });

type Search = Partial<Record<'type' | 'shop', string | string[]>>;
const isErrand = (v: unknown): v is ErrandType => ERRAND_TYPES.includes(v as ErrandType);

/** «اطلب أي شيء»: a courier buys it or carries it. */
export default async function DeliveryPage({ searchParams }: { searchParams: Promise<Search> }) {
  const asked = await searchParams;
  const type = isErrand(asked.type) ? asked.type : 'buy_for_me';
  const user = await currentUser();
  const header = <PageHeader title="اطلب أي شيء" subtitle="مندوب داري يشتريه لك أو ينقله، من أي مكان في سلمية" />;

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <OrderTiles chosen={type} />
        <p className="mt-4 text-muted">{ERRAND_TEXT[type].ask} مثلاً: {ERRAND_TEXT[type].example}.</p>
        <ButtonLink href={`/login?next=${encodeURIComponent(`/delivery?type=${type}`)}`} size="lg" className="mt-5 w-full">سجّل دخولك واطلب</ButtonLink>
      </div>
    );
  }

  const shop = typeof asked.shop === 'string' ? await apiOrNull<BusinessDetail>(`/businesses/by-slug/${encodeURIComponent(asked.shop)}`) : null;
  const [addresses, start, mine] = await Promise.all([
    api<SavedAddress[]>('/me/addresses'),
    api<ErrandQuote>('/deliveries/quote', { method: 'POST', body: { citySlug: config.city } }),
    api<Page<DeliveryTask>>('/deliveries', { query: { limit: 10 } }),
  ]);
  const from: PlaceDraft | null = shop && { text: [shop.name, shop.address].filter(Boolean).join('، '), location: shop.location, phone: '' };
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        {header}
        <ErrandForm key={`${type}|${shop?.id}`} type={type} shop={from} addresses={addresses} start={start} />
      </div>
      {mine.items.length > 0 && (
        <aside>
          <SectionHeader title="توصيلاتي" />
          <ErrandList tasks={mine.items} />
        </aside>
      )}
    </div>
  );
}
