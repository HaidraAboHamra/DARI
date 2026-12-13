import { Inject, Injectable } from '@nestjs/common';
import type { PromoBanner, PromoBannerInput, PromoPlacement } from '@dari/contracts';
import { and, asc, desc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { NotFoundError } from '../../common/errors/app-error';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { promoBanners } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';

type Row = typeof promoBanners.$inferSelect;
const MAX_LIVE = 6;

const dto = (r: Row): PromoBanner => ({
  id: r.id,
  placement: r.placement,
  title: r.title,
  subtitle: r.subtitle,
  imageUrl: r.imageUrl,
  href: r.href,
  tone: r.tone,
  businessId: r.businessId,
  startsAt: r.startsAt?.toISOString() ?? null,
  endsAt: r.endsAt?.toISOString() ?? null,
  active: r.active,
  sort: r.sort,
  impressions: r.impressions,
  clicks: r.clicks,
});

/** In-app banners (phase 5): sold to merchants as ads, or Dari's own campaigns. */
@Injectable()
export class PromosService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Live banners for one placement; each read counts as an impression. */
  async live(placement: PromoPlacement): Promise<PromoBanner[]> {
    const now = sql`now()`;
    const rows = await this.db
      .select()
      .from(promoBanners)
      .where(
        and(
          eq(promoBanners.placement, placement),
          eq(promoBanners.active, true),
          or(isNull(promoBanners.startsAt), lte(promoBanners.startsAt, now)),
          or(isNull(promoBanners.endsAt), gt(promoBanners.endsAt, now)),
        ),
      )
      .orderBy(asc(promoBanners.sort), desc(promoBanners.id))
      .limit(MAX_LIVE);
    if (rows.length) {
      await this.db
        .update(promoBanners)
        .set({ impressions: sql`${promoBanners.impressions} + 1` })
        .where(sql`${promoBanners.id} in ${rows.map((r) => r.id)}`);
    }
    return rows.map(dto);
  }

  async click(id: string): Promise<void> {
    await this.db.update(promoBanners).set({ clicks: sql`${promoBanners.clicks} + 1` }).where(eq(promoBanners.id, id));
  }

  async all(): Promise<PromoBanner[]> {
    const rows = await this.db.select().from(promoBanners).orderBy(asc(promoBanners.placement), asc(promoBanners.sort), desc(promoBanners.id)).limit(200);
    return rows.map(dto);
  }

  async create(staff: AuthUser, input: PromoBannerInput): Promise<PromoBanner> {
    const [row] = await this.db.insert(promoBanners).values({ ...this.values(input), createdById: staff.id }).returning();
    await this.audit.record(this.db, { actorId: staff.id, action: 'promo.created', entityType: 'promo', entityId: row!.id, changes: { title: input.title, placement: input.placement } });
    return dto(row!);
  }

  async update(staff: AuthUser, id: string, input: PromoBannerInput): Promise<PromoBanner> {
    const [row] = await this.db.update(promoBanners).set(this.values(input)).where(eq(promoBanners.id, id)).returning();
    if (!row) throw new NotFoundError('الإعلان');
    await this.audit.record(this.db, { actorId: staff.id, action: 'promo.updated', entityType: 'promo', entityId: id, changes: { active: input.active } });
    return dto(row);
  }

  async remove(staff: AuthUser, id: string): Promise<void> {
    const [row] = await this.db.delete(promoBanners).where(eq(promoBanners.id, id)).returning({ id: promoBanners.id });
    if (!row) throw new NotFoundError('الإعلان');
    await this.audit.record(this.db, { actorId: staff.id, action: 'promo.deleted', entityType: 'promo', entityId: id });
  }

  private values(input: PromoBannerInput) {
    return {
      placement: input.placement,
      title: input.title,
      subtitle: input.subtitle ?? null,
      imageUrl: input.imageUrl ?? null,
      href: input.href ?? null,
      tone: input.tone,
      businessId: input.businessId ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      active: input.active,
      sort: input.sort,
    };
  }
}
