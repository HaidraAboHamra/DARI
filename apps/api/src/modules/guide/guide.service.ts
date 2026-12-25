import { Inject, Injectable } from '@nestjs/common';
import { type GuideArticle, type GuideCard, type GuideFacts, guideFieldsToReview, type GuideIndex, type GuidePlace, type GuideRoute } from '@dari/contracts';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { NotFoundError } from '../../common/errors/app-error';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { guideArticles, guideRoutes, guideRouteStops, places } from '../../infrastructure/database/schema';
import { CitiesService } from '../cities/cities.service';

type PlaceRow = typeof places.$inferSelect;

/** Read side of the tourist guide. `staff` (content.publish) also sees drafts; nobody else does. */
@Injectable()
export class GuideService {
  constructor(
    @Inject(DB_READ) private readonly db: Database,
    private readonly cities: CitiesService,
  ) {}

  async index(citySlug: string, staff: boolean): Promise<GuideIndex> {
    const city = await this.cities.getBySlug(citySlug);
    const [articles, routes, stops] = await Promise.all([
      this.db
        .select()
        .from(guideArticles)
        .where(and(eq(guideArticles.cityId, city.id), visible(guideArticles.status, staff)))
        .orderBy(asc(guideArticles.sortOrder), asc(guideArticles.name)),
      this.db
        .select()
        .from(guideRoutes)
        .where(and(eq(guideRoutes.cityId, city.id), visible(guideRoutes.status, staff)))
        .orderBy(asc(guideRoutes.sortOrder), asc(guideRoutes.title)),
      this.db
        .select({ routeId: guideRouteStops.routeId, place: places })
        .from(guideRouteStops)
        .innerJoin(places, eq(places.id, guideRouteStops.placeId)),
    ]);
    return {
      articles: articles.map<GuideCard>((a) => ({ slug: a.slug, name: a.name, summary: a.summary, image: a.images[0] ?? null, status: a.status, isSample: a.isSample })),
      routes: routes.map((r) => ({
        slug: r.slug,
        title: r.title,
        summary: r.summary,
        stopCount: stops.filter((s) => s.routeId === r.id && onMap(s.place)).length,
        status: r.status,
        isSample: r.isSample,
      })),
    };
  }

  async article(slug: string, staff: boolean): Promise<GuideArticle> {
    const [row] = await this.db
      .select({ a: guideArticles, place: places })
      .from(guideArticles)
      .leftJoin(places, eq(places.id, guideArticles.placeId))
      .where(and(eq(guideArticles.slug, slug), visible(guideArticles.status, staff)));
    if (!row) throw new NotFoundError('المعلم');
    const { a, place } = row;
    const facts: GuideFacts = {
      summary: a.summary,
      description: a.description,
      history: a.history,
      images: a.images,
      directions: a.directions,
      bestTime: a.bestTime,
      duration: a.duration,
      siteCondition: a.siteCondition,
      safety: a.safety,
      sources: a.sources,
    };
    return {
      ...facts,
      slug: a.slug,
      name: a.name,
      status: a.status,
      isSample: a.isSample,
      place: place && onMap(place) ? toGuidePlace(place) : null,
      lastReviewedAt: a.lastReviewedAt?.toISOString() ?? null,
      needsReview: staff ? guideFieldsToReview(facts, a.unconfirmed) : [],
      editorNote: staff ? a.editorNote : null,
    };
  }

  async route(slug: string, staff: boolean): Promise<GuideRoute> {
    const [r] = await this.db
      .select()
      .from(guideRoutes)
      .where(and(eq(guideRoutes.slug, slug), visible(guideRoutes.status, staff)));
    if (!r) throw new NotFoundError('المسار');
    const rows = await this.db
      .select({ stop: guideRouteStops, place: places, articleSlug: guideArticles.slug })
      .from(guideRouteStops)
      .innerJoin(places, and(eq(places.id, guideRouteStops.placeId), eq(places.status, 'published'), isNull(places.deletedAt)))
      .leftJoin(guideArticles, and(eq(guideArticles.placeId, places.id), eq(guideArticles.status, 'published')))
      .where(eq(guideRouteStops.routeId, r.id))
      .orderBy(asc(guideRouteStops.position), asc(guideArticles.sortOrder));
    const seen = new Set<string>();
    return {
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      description: r.description,
      duration: r.duration,
      status: r.status,
      isSample: r.isSample,
      stops: rows
        .filter(({ stop }) => !seen.has(stop.id) && seen.add(stop.id))
        .map(({ stop, place, articleSlug }) => ({ place: toGuidePlace(place), note: stop.note, isAd: stop.isAd, articleSlug })),
    };
  }
}

type StatusColumn = typeof guideArticles.status | typeof guideRoutes.status;
const visible = (status: StatusColumn, staff: boolean) => (staff ? ne(status, 'archived') : eq(status, 'published'));
const onMap = (p: PlaceRow) => p.status === 'published' && !p.deletedAt;
const toGuidePlace = (p: PlaceRow): GuidePlace => ({ slug: p.slug, name: p.name, lat: p.lat, lng: p.lng });
