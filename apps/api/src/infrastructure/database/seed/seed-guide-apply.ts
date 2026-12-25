import { eq, inArray } from 'drizzle-orm';
import type { Database } from '../database.module';
import * as s from '../schema';
import { SALAMIYAH } from './seed-data';
import { GUIDE_DRAFTS, GUIDE_ROUTE_DRAFT } from './seed-guide-data';
import { once } from './seed-places-apply';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Stop = { place: string; note?: string; isAd?: boolean };

async function cityOf(db: Database): Promise<string> {
  const [city] = await db.select().from(s.cities).where(eq(s.cities.slug, SALAMIYAH.slug));
  return city!.id;
}

async function placeIds(tx: Tx, slugs: string[]): Promise<Map<string, string>> {
  const rows = await tx.select({ id: s.places.id, slug: s.places.slug }).from(s.places).where(inArray(s.places.slug, slugs));
  return new Map(rows.map((r) => [r.slug, r.id]));
}

async function addRoute(tx: Tx, route: typeof s.guideRoutes.$inferInsert, stops: Stop[]): Promise<void> {
  const [row] = await tx.insert(s.guideRoutes).values(route).onConflictDoNothing({ target: s.guideRoutes.slug }).returning();
  if (!row) return;
  const ids = await placeIds(tx, stops.map((x) => x.place));
  const values = stops.flatMap(({ place, ...x }, position) => (ids.has(place) ? [{ ...x, routeId: row.id, placeId: ids.get(place)!, position }] : []));
  if (values.length) await tx.insert(s.guideRouteStops).values(values);
}

/** Drafts of the guide, production included: nothing here is visible until someone publishes it. */
export async function applyGuideDrafts(db: Database): Promise<boolean> {
  const cityId = await cityOf(db);
  return once(db, 'guide-drafts-v1', async (tx) => {
    const ids = await placeIds(tx, GUIDE_DRAFTS.map((d) => d.place));
    await tx
      .insert(s.guideArticles)
      .values(GUIDE_DRAFTS.map(({ place, ...d }, i) => ({ ...d, cityId, placeId: ids.get(place) ?? null, sortOrder: (i + 1) * 10 })))
      .onConflictDoNothing({ target: s.guideArticles.slug });
    const { stops, ...route } = GUIDE_ROUTE_DRAFT;
    await addRoute(tx, { ...route, cityId, sortOrder: 10 }, stops.map((place) => ({ place })));
  });
}

/** DEMO page and route for development and the test server only, invented and marked «تجريبي». */
export async function applyGuideDemo(db: Database): Promise<boolean> {
  const cityId = await cityOf(db);
  return once(db, 'guide-demo-v1', async (tx) => {
    const ids = await placeIds(tx, ['demo-landmark']);
    await tx.insert(s.guideArticles).values({
      cityId,
      placeId: ids.get('demo-landmark') ?? null,
      slug: 'demo-landmark',
      name: 'معلم تجريبي',
      summary: 'صفحة تجريبية تُظهر شكل الدليل بعد اكتمال معلوماته.',
      description: 'نص تجريبي: هنا يُكتب وصف المعلم كما يراه الزائر.\n\nكل ما في هذه الصفحة مخترع للتجربة.',
      history: 'نص تجريبي: هنا يُكتب تاريخ المعلم مع مصادره.',
      images: [{ url: '/share.png', alt: 'صورة تجريبية', author: 'داري', license: 'تجريبي', licenseUrl: null, sourceUrl: null }],
      directions: 'نص تجريبي: من الساحة سيراً على الأقدام.',
      bestTime: 'تجريبي: الصباح',
      duration: 'تجريبي: ساعة',
      siteCondition: 'نص تجريبي: الموقع مفتوح.',
      safety: 'نص تجريبي: انتبه إلى الدرج.',
      sources: [{ title: 'مصدر تجريبي', url: null }],
      lastReviewedAt: new Date('2026-12-25T09:00:00Z'),
      status: 'published',
      isSample: true,
    });
    await addRoute(tx, { cityId, slug: 'demo-day', title: 'مسار تجريبي', summary: 'أربع محطات، إحداها إعلان.', description: 'مسار مخترع للتجربة.', duration: 'تجريبي: نصف يوم', status: 'published', isSample: true }, [
      { place: 'demo-landmark', note: 'تجريبي: ابدأ من هنا' },
      { place: 'demo-pharmacy-4' },
      { place: 'demo-pharmacy-day', note: 'تجريبي: محطة مدفوعة', isAd: true },
      { place: 'demo-pharmacy-5' },
    ]);
  });
}
