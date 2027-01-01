import { Inject, Injectable } from '@nestjs/common';
import { type AddStaffInput, PLATFORM_ROLE_PERMISSIONS, type PlatformPermission, platformPermissionsOf, type PlatformRole, type RecordPaymentInput, type SetAccessInput, type UserProfile } from '@dari/contracts';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { businesses, couriers, planPayments, propertyListings, sessions, users } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { CouriersService } from '../delivery/couriers.service';
import { AuditService } from '../platform/audit.service';
import { assertTrustedPhone, toProfile } from '../users/users.service';

const DAY_MS = 86_400_000;

/**
 * Platform administration (blueprint §16, financial doc §4, §8): manual subscription
 * billing, featured placements and staff roles — every action audited.
 */
@Injectable()
export class AdminService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly couriers: CouriersService,
  ) {}

  async revenueSummary() {
    const [row] = await this.db
      .select({
        total30d: sql<number>`coalesce(sum(${planPayments.amount}) filter (where ${planPayments.createdAt} > now() - interval '30 days'), 0)::bigint`,
        paying: sql<number>`(select count(*) from ${businesses} where ${businesses.plan} <> 'free' and ${businesses.planExpiresAt} > now())::int`,
      })
      .from(planPayments);
    return { subscriptionRevenue30d: Number(row?.total30d ?? 0), payingBusinesses: row?.paying ?? 0 };
  }

  async featureBusiness(admin: AuthUser, businessId: string, days: number) {
    const featuredUntil = days > 0 ? new Date(Date.now() + days * DAY_MS) : null;
    const [row] = await this.db.update(businesses).set({ featuredUntil }).where(eq(businesses.id, businessId)).returning({ slug: businesses.slug });
    if (!row) throw new NotFoundError('النشاط التجاري');
    await this.audit.record(this.db, { actorId: admin.id, action: 'business.featured', entityType: 'business', entityId: businessId, businessId, changes: { days } });
    await this.cache.invalidate(`business:page:${row.slug}`);
    return { featuredUntil: featuredUntil?.toISOString() ?? null };
  }

  async featureListing(admin: AuthUser, listingId: string, days: number) {
    const featuredUntil = days > 0 ? new Date(Date.now() + days * DAY_MS) : null;
    const [row] = await this.db.update(propertyListings).set({ featuredUntil }).where(eq(propertyListings.id, listingId)).returning({ id: propertyListings.id });
    if (!row) throw new NotFoundError('العقار');
    await this.audit.record(this.db, { actorId: admin.id, action: 'listing.featured', entityType: 'listing', entityId: listingId, changes: { days } });
    return { featuredUntil: featuredUntil?.toISOString() ?? null };
  }

  async findUserByPhone(phone: string): Promise<UserProfile> {
    const [row] = await this.db.select().from(users).where(eq(users.phone, phone));
    if (!row) throw new NotFoundError('المستخدم');
    return toProfile(row);
  }

  /**
   * Changes a platform role. The user's sessions are revoked so the new rights (or their removal)
   * apply at the next sign-in instead of lingering in long-lived refresh tokens.
   */
  async setRole(admin: AuthUser, userId: string, role: PlatformRole): Promise<UserProfile> {
    return this.setAccess(admin, userId, { role, permissions: [] });
  }

  /**
   * Sets a person's access: a preset role plus individually granted permissions. Nobody can grant
   * more than they hold, only a full admin can make admins or hand out `users.roles`, and the
   * person's sessions end so the new rights apply at once.
   */
  async setAccess(actor: AuthUser, userId: string, input: SetAccessInput): Promise<UserProfile> {
    const permissions = [...new Set(input.permissions)].filter((p) => !PLATFORM_ROLE_PERMISSIONS[input.role].includes(p));
    if (userId === actor.id && input.role !== actor.role) throw new ValidationError('لا يمكنك تغيير دورك بنفسك');
    this.assertCanGrant(actor, input.role, permissions);
    return this.db.transaction(async (tx) => {
      const [before] = await tx.select({ role: users.role, permissions: users.permissions, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).for('update');
      if (!before || before.deletedAt) throw new NotFoundError('المستخدم');
      if (input.role !== 'citizen' || permissions.length) await assertTrustedPhone(tx, userId);
      if (actor.role !== 'admin') {
        const mine = platformPermissionsOf(actor);
        if (platformPermissionsOf(before).some((p) => !mine.includes(p))) throw new ForbiddenError('لا يمكنك تعديل صلاحيات موظف يملك أكثر منك');
      }
      const [row] = await tx.update(users).set({ role: input.role, permissions }).where(eq(users.id, userId)).returning();
      const changed = before.role !== input.role || before.permissions.join() !== permissions.join();
      // A courier profile follows the role: taken away with it, and working again when it returns.
      if (before.role === 'courier' && input.role !== 'courier') await tx.update(couriers).set({ status: 'suspended', online: false }).where(eq(couriers.userId, userId));
      if (before.role !== 'courier' && input.role === 'courier') await this.couriers.enrol(tx, userId, actor.id);
      if (changed && userId !== actor.id) {
        await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      }
      await this.audit.record(tx, {
        actorId: actor.id,
        action: 'user.access',
        entityType: 'user',
        entityId: userId,
        changes: { from: { role: before.role, permissions: before.permissions }, to: { role: input.role, permissions } },
      });
      return toProfile(row!);
    });
  }

  /** Adds an employee by phone number (creating the account if they have not signed up yet). */
  async addStaff(actor: AuthUser, input: AddStaffInput): Promise<UserProfile> {
    const [existing] = await this.db.select({ id: users.id }).from(users).where(eq(users.phone, input.phone));
    let id = existing?.id;
    if (!id) {
      this.assertCanGrant(actor, input.role, input.permissions);
      const [created] = await this.db.insert(users).values({ phone: input.phone, name: input.name ?? null }).onConflictDoNothing().returning({ id: users.id });
      id = created?.id ?? (await this.db.select({ id: users.id }).from(users).where(eq(users.phone, input.phone)))[0]!.id;
    } else if (input.name) {
      await this.db.update(users).set({ name: input.name }).where(and(eq(users.id, id), isNull(users.name)));
    }
    return this.setAccess(actor, id, input);
  }

  private assertCanGrant(actor: AuthUser, role: PlatformRole, permissions: readonly PlatformPermission[]): void {
    if (actor.role === 'admin') return;
    if (role === 'admin' || permissions.includes('users.roles') || PLATFORM_ROLE_PERMISSIONS[role].includes('users.roles')) {
      throw new ForbiddenError('منح الإدارة أو صلاحية إضافة الموظفين للمدير العام فقط');
    }
    const mine = platformPermissionsOf(actor);
    const extra = [...PLATFORM_ROLE_PERMISSIONS[role], ...permissions].filter((p) => !mine.includes(p));
    if (extra.length) throw new ForbiddenError('لا يمكنك منح صلاحيات لا تملكها');
  }
}
