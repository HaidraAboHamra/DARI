import type { GuideIndex } from '@dari/contracts';
import { GuideUnavailable, LandmarkCard, RouteCard } from '@/components/guide/parts';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { shareMeta } from '@/lib/share';

export const metadata = shareMeta({ title: 'اكتشف سلمية', description: 'معالم سلمية ومساراتها: ما هي، وأين تقع، وكيف تصل إليها.' });

export default async function GuidePage() {
  const guide = await api<GuideIndex>('/guide', { query: { city: config.city }, revalidate: 60 }).catch(() => null);
  return (
    <>
      <PageHeader title="اكتشف سلمية" subtitle="معالم المدينة ومساراتها">
        <ButtonLink href="/city-map?layer=landmarks" variant="secondary">
          المعالم على الخريطة
        </ButtonLink>
      </PageHeader>
      {!guide ? (
        <GuideUnavailable href="/guide" />
      ) : guide.articles.length + guide.routes.length === 0 ? (
        <EmptyState title="الدليل قيد الإعداد" hint="نراجع معلومات المعالم قبل نشرها. تجد مواقعها الآن على الخريطة." />
      ) : (
        <div className="flex flex-col gap-10">
          {guide.articles.length > 0 && (
            <section>
              <SectionHeader title="المعالم" count={guide.articles.length} />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {guide.articles.map((a) => (
                  <LandmarkCard key={a.slug} item={a} />
                ))}
              </div>
            </section>
          )}
          {guide.routes.length > 0 && (
            <section>
              <SectionHeader title="مسارات" count={guide.routes.length} />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {guide.routes.map((r) => (
                  <RouteCard key={r.slug} item={r} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
