import { type Article, type BusinessSummary, type CityEvent, type Coupon, type Deal, ERRAND_LABEL, ERRAND_TEXT, ERRAND_TYPES, type GuideIndex, type Job, type Page } from '@dari/contracts';
import Link from 'next/link';
import { ArticleCard, JobCard } from '@/components/content/cards';
import { CodeList, DealStrip } from '@/components/content/deals';
import { EventCard } from '@/components/content/event-card';
import { PromoStrip } from '@/components/content/promo-strip';
import { BusinessCard } from '@/components/directory/business-card';
import { LandmarkCard } from '@/components/guide/parts';
import { SearchBar } from '@/components/directory/search-bar';
import { ServiceGrid } from '@/components/directory/service-grid';
import { MapIcon } from '@/components/ui/icons';
import { SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { greeting } from '@/lib/format';
import { ERRAND_ICON } from './delivery/errands';

const more = (href: string) => (
  <Link href={href} className="-my-2 inline-flex min-h-10 items-center px-2 text-sm font-semibold text-gold-deep hover:underline">
    عرض الكل
  </Link>
);

export default async function HomePage() {
  const query = { city: config.city, limit: 4 };
  const [businesses, news, jobs, events, guide, deals, codes] = await Promise.all([
    api<Page<BusinessSummary>>('/businesses', { query: { ...query, limit: 6 }, revalidate: 60 }),
    api<Page<Article>>('/news', { query, revalidate: 60 }),
    api<Page<Job>>('/jobs', { query, revalidate: 60 }),
    api<Page<CityEvent>>('/events', { query, revalidate: 60 }),
    api<GuideIndex>('/guide', { query: { city: config.city }, revalidate: 60 }).catch(() => null),
    api<Deal[]>('/deals', { query: { city: config.city, limit: 12 }, revalidate: 60 }).catch(() => []),
    api<Coupon[]>('/codes', { revalidate: 60 }).catch(() => []),
  ]);

  return (
    <div className="flex flex-col gap-10">
      <section className="night -mx-4 -mt-6 overflow-hidden px-4 pt-8 pb-10 text-ivory sm:mx-0 sm:mt-0 sm:rounded-[2rem] sm:px-10 sm:py-12">
        <p className="text-sm text-champagne/80">{greeting()} 👋</p>
        <h1 className="mt-1 font-display text-4xl font-bold leading-tight sm:text-5xl">
          شو بدك <span className="bg-clip-text text-transparent gold-gradient">اليوم؟</span>
        </h1>
        <div className="mt-5 max-w-2xl">
          <SearchBar tone="night" />
        </div>
        <ul aria-label="اطلب أي شيء" className="mt-5 grid max-w-2xl grid-cols-3 gap-2 sm:gap-3">
          {ERRAND_TYPES.map((t) => {
            const Icon = ERRAND_ICON[t];
            return (
              <li key={t}>
                <Link href={`/delivery?type=${t}`} className="flex h-full min-h-28 flex-col items-center justify-center gap-1 rounded-2xl border border-champagne/30 bg-white/10 p-2 text-center transition hover:bg-white/15 active:scale-[.98]">
                  <Icon className="size-8 text-champagne" />
                  <span className="font-bold">{ERRAND_LABEL[t]}</span>
                  <span className="text-xs text-ivory/70">{ERRAND_TEXT[t].hint}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <Link href="/assistant" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-champagne/40 px-4 text-sm font-semibold text-champagne hover:bg-white/10">
          ✦ اسأل مساعد المدينة الذكي
        </Link>
      </section>

      <Link href="/city-map" className="card -mt-4 flex items-center gap-4 p-4 transition hover:shadow-lg active:scale-[.99]">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-navy text-champagne">
          <MapIcon className="h-7 w-7" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold text-navy">خريطة سلمية</span>
          <span className="block text-sm text-muted">صيدليات ومعالم ومحلات: الأقرب إليك، والمفتوح الآن</span>
        </span>
        <span aria-hidden="true" className="text-2xl text-muted">‹</span>
      </Link>

      <PromoStrip placement="home" />

      {deals.length > 0 && (
        <section>
          <SectionHeader title="عروض اليوم" />
          <DealStrip deals={deals} />
        </section>
      )}
      {codes.length > 0 && <section aria-label="أكواد داري"><CodeList codes={codes} place="في كل المحلات" /></section>}

      <section aria-labelledby="services">
        <h2 id="services" className="sr-only">الخدمات</h2>
        <ServiceGrid />
      </section>

      {news.items.length > 0 && (
        <section>
          <SectionHeader title="نبض المدينة" action={more('/news')} />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {news.items.map((a) => (
              <ArticleCard key={a.id} article={a} />
            ))}
          </div>
        </section>
      )}

      {events.items.length > 0 && (
        <section>
          <SectionHeader title="فعاليات ورحلات قادمة" action={more('/events')} />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {events.items.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </section>
      )}

      {!!guide?.articles.length && (
        <section>
          <SectionHeader title="اكتشف سلمية" action={more('/guide')} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {guide.articles.slice(0, 3).map((a) => (
              <LandmarkCard key={a.slug} item={a} />
            ))}
          </div>
        </section>
      )}

      {businesses.items.length > 0 && (
        <section>
          <SectionHeader title="الأعلى تقييماً" action={more('/explore')} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.items.map((b) => (
              <BusinessCard key={b.id} business={b} />
            ))}
          </div>
        </section>
      )}

      {jobs.items.length > 0 && (
        <section>
          <SectionHeader title="فرص عمل في سلمية" action={more('/jobs')} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {jobs.items.map((j) => (
              <JobCard key={j.id} job={j} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
