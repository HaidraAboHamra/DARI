import { draftOf, isRideActive, ORDER_KIND, type Page, type PlaceDraft, type Ride, type SavedAddress } from '@dari/contracts';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { OrderTiles } from '@/components/delivery/order-tiles';
import { RideList } from '@/components/rides/ride-list';
import { ButtonLink } from '@/components/ui/button';
import { ShieldIcon } from '@/components/ui/icons';
import { PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { currentUser } from '@/lib/session';
import { shareMeta } from '@/lib/share';
import { RideForm } from './ride-form';

export const metadata = shareMeta({ title: 'وصّلني: اطلب سيارة', description: 'سيارة من مكانك إلى وجهتك في سلمية وحولها، بسعر ثابت تراه قبل الطلب.' });

const RECENT = 4;
/** Where this person went lately, each place once. */
const recentPlaces = (rides: Ride[], saved: SavedAddress[]): PlaceDraft[] => {
  const places = new Map(rides.filter((r) => r.status === 'completed').map((r) => [r.dropoff.text, draftOf(r.dropoff)]));
  saved.forEach((a) => places.delete(a.place.text));
  return [...places.values()].slice(0, RECENT);
};

function Safety() {
  return (
    <section className="card flex gap-3 bg-champagne/25 p-4 text-sm">
      <ShieldIcon className="size-7 shrink-0 text-gold-deep" />
      <p>
        <b className="block text-navy">رحلتك بأمان</b>
        سائقون اعتمدتهم داري، ورمز بدء لا يعرفه غيرك، ورابط يتابعك به أهلك، وزر طوارئ يصل فريق داري فوراً.
      </p>
    </section>
  );
}

/** «وصّلني»: a car from here to there. */
export default async function GoPage({ searchParams }: { searchParams: Promise<{ again?: string | string[] }> }) {
  const { again } = await searchParams;
  const user = await currentUser();
  const header = (
    <>
      <PageHeader title={ORDER_KIND.ride.label} subtitle="سيارة من مكانك إلى وجهتك، بسعر تعرفه قبل الطلب" />
      <div className="mb-4"><OrderTiles chosen="ride" /></div>
    </>
  );
  if (!user) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col">
        {header}
        <ol className="card mb-4 flex list-inside list-decimal flex-col gap-2 p-5 marker:font-bold marker:text-gold-deep">
          <li>حدّد مكانك ووجهتك على الخريطة</li>
          <li>اختر السيارة وشاهد سعرها الثابت</li>
          <li>تابع السائق حتى يصل إليك، وادفع نقداً أو من محفظتك</li>
        </ol>
        <Safety />
        <ButtonLink href="/login?next=/go" size="lg" className="mt-5 w-full">سجّل دخولك واطلب سيارة</ButtonLink>
      </div>
    );
  }

  const [{ ride }, upcoming, history, addresses, same] = await Promise.all([
    api<{ ride: Ride | null }>('/rides/current'),
    api<Ride[]>('/rides/upcoming'),
    api<Page<Ride>>('/rides', { query: { limit: 20 } }),
    api<SavedAddress[]>('/me/addresses'),
    typeof again === 'string' ? apiOrNull<Ride>(`/rides/${encodeURIComponent(again)}`) : null,
  ]);
  if (ride && isRideActive(ride.status)) redirect(`/rides/${ride.id}`);
  const past = history.items.filter((r) => r.status !== 'scheduled').slice(0, 5);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        {header}
        <RideForm key={same?.id} addresses={addresses} recent={recentPlaces(history.items, addresses)} again={same && !same.rider ? same : null} />
      </div>
      <aside className="flex flex-col gap-6">
        {upcoming.length > 0 && <section><SectionHeader title="مواعيدك القادمة" count={upcoming.length} /><RideList rides={upcoming} /></section>}
        <Safety />
        {past.length > 0 && <section><SectionHeader title="مشاويري" /><RideList rides={past} /></section>}
        <p className="text-sm text-muted">عندك سيارة أو دراجة؟ <Link href="/drive" className="inline-flex min-h-10 items-center font-semibold text-gold-deep underline">انقل الركاب مع داري</Link></p>
      </aside>
    </div>
  );
}
