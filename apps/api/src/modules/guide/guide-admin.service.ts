import { Inject, Injectable } from '@nestjs/common';
import { type AdminGuideArticle, guidePublishBlockers, type SaveGuideArticleInput, type SaveGuideRouteInput } from '@dari/contracts';
import { and, eq, ne } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { guideArticles, guideRoutes } from '../../infrastructure/database/schema';
import { PlacesAdminService } from '../map/places-admin.service';
import { MediaService } from '../media/media.service';
import { AuditService } from '../platform/audit.service';
import { GuideService } from './guide.service';

type ArticleRow = typeof guideArticles.$inferSelect;

/** Editing and publishing the tourist guide. A page with unconfirmed facts never goes (or stays) public. */
@Injectable()
export class GuideAdminService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly guide: GuideService,
    private readonly media: MediaService,
    private readonly places: PlacesAdminService,
    private readonly audit: AuditService,
  ) {}

  async article(slug: string): Promise<AdminGuideArticle> {
    const [row] = await this.db.select().from(guideArticles).where(and(eq(guideArticles.slug, slug), ne(guideArticles.status, 'archived')));
    if (!row) throw new NotFoundError('المعلم');
    return { ...(await this.guide.article(slug, true)), unconfirmed: row.unconfirmed, blockers: guidePublishBlockers(row, row.unconfirmed) };
  }

  async saveArticle(actor: AuthUser, slug: string, { reviewed, ...input }: SaveGuideArticleInput): Promise<AdminGuideArticle> {
    const uploaded = input.images.map((i) => i.url).filter((u) => !u.startsWith('/'));
    const own = await this.media.ownUrls(uploaded);
    const images = input.images.map((i) => (i.url.startsWith('/') ? i : { ...i, url: own[uploaded.indexOf(i.url)]! }));
    const cityId = await this.db.transaction(async (tx) => {
      const row = await this.locked(tx, slug);
      const next = { ...input, images };
      if (row.status === 'published') this.assertReady(next);
      await tx
        .update(guideArticles)
        .set({ ...next, ...(reviewed && { lastReviewedAt: new Date() }) })
        .where(eq(guideArticles.id, row.id));
      const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => JSON.stringify(row[k] ?? null) !== JSON.stringify(next[k] ?? null));
      await this.audit.record(tx, { actorId: actor.id, action: 'guide.updated', entityType: 'guide_article', entityId: row.id, changes: { fields: changed } });
      return row.cityId;
    });
    await this.places.changed(cityId);
    return this.article(slug);
  }

  async publishArticle(actor: AuthUser, slug: string, published: boolean): Promise<AdminGuideArticle> {
    const cityId = await this.db.transaction(async (tx) => {
      const row = await this.locked(tx, slug);
      if (published) this.assertReady(row);
      const status = published ? ('published' as const) : ('draft' as const);
      await tx.update(guideArticles).set({ status }).where(eq(guideArticles.id, row.id));
      await this.audit.record(tx, { actorId: actor.id, action: 'guide.status', entityType: 'guide_article', entityId: row.id, changes: { from: row.status, to: status } });
      return row.cityId;
    });
    await this.places.changed(cityId);
    return this.article(slug);
  }

  async saveRoute(actor: AuthUser, slug: string, input: SaveGuideRouteInput) {
    await this.changeRoute(actor, slug, input, 'guide.updated');
    return this.guide.route(slug, true);
  }

  async publishRoute(actor: AuthUser, slug: string, published: boolean) {
    if (published && (await this.guide.route(slug, true)).stops.length < 2) throw new ValidationError('المسار يحتاج محطتين على الأقل ظاهرتين على الخريطة');
    await this.changeRoute(actor, slug, { status: published ? 'published' : 'draft' }, 'guide.status');
    return this.guide.route(slug, true);
  }

  private async changeRoute(actor: AuthUser, slug: string, set: Partial<typeof guideRoutes.$inferInsert>, action: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.update(guideRoutes).set(set).where(and(eq(guideRoutes.slug, slug), ne(guideRoutes.status, 'archived'))).returning();
      if (!row) throw new NotFoundError('المسار');
      await this.audit.record(tx, { actorId: actor.id, action, entityType: 'guide_route', entityId: row.id, changes: set });
    });
  }

  private assertReady(row: Omit<SaveGuideArticleInput, 'reviewed'> | ArticleRow): void {
    const blockers = guidePublishBlockers(row, row.unconfirmed);
    if (blockers.length) throw new ValidationError(`لا يمكن نشر الصفحة: ${blockers.join('، ')}`);
  }

  private async locked(tx: DbExecutor, slug: string): Promise<ArticleRow> {
    const [row] = await tx.select().from(guideArticles).where(and(eq(guideArticles.slug, slug), ne(guideArticles.status, 'archived'))).for('update');
    if (!row) throw new NotFoundError('المعلم');
    return row;
  }
}
