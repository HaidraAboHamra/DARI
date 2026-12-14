import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminDashboard,
  type AdminMerchantQuery,
  type AdminMerchantRow,
  type AdminUserQuery,
  type AdminUserRow,
  type AuditQuery,
  type AuditRow,
  effectivePlan,
  hasPlatformPermission,
  type PlatformPermission,
  platformPermissionsOf,
  RIDE_ACTIVE_STATUSES,
} from '@dari/contracts';
import { and, desc, eq, gte, ilike, inArray, isNotNull, lt, ne, or, type SQL, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { NotFoundError } from '../../common/errors/app-error';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { auditLogs, businesses, businessMembers, drivers, orders, planPayments, rides, subscriptionRequests, topupRequests, users, withdrawals } from '../../infrastructure/database/schema';
import { FinanceService } from '../team/finance.service';

const COMPLETED = ['delivered', 'picked_up'] as const;
const count = sql<number>`count(*)::int`;

/** Read models for the staff console (app and web). Each section is computed only for those allowed to see it. */
@Injectable()
export class AdminConsoleService {
  constructor(
    @Inject(DB_READ) private readonly db: Database,
    private readonly finance: FinanceService,
  ) {}

  async dashboard(user: AuthUser): Promise<AdminDashboard> {
    const can = (p: PlatformPermission) => hasPlatformPermission(user, p);
    const when = <T>(allowed: boolean, load: () => Promise<T>) => (allowed ? load() : Promise.resolve(null));
    const counted = (allowed: boolean, query: Promise<{ n: number }[]>) => (allowed ? query.then((r) => r[0]?.n ?? 0) : Promise.resolve(null));
    const [topups, withdrawalsPending, driversPending, sos, liveRides] = await Promise.all([
      counted(can('wallet.view'), this.db.select({ n: count }).from(topupRequests).where(eq(topupRequests.status, 'pending'))),
      counted(can('wallet.view'), this.db.select({ n: count }).from(withdrawals).where(eq(withdrawals.status, 'pending'))),
      counted(can('rides.view'), this.db.select({ n: count }).from(drivers).where(eq(drivers.status, 'pending'))),
      counted(can('rides.view'), this.db.select({ n: count }).from(rides).where(and(isNotNull(rides.sosAt), inArray(rides.status, [...RIDE_ACTIVE_STATUSES])))),
      counted(can('rides.view'), this.db.select({ n: count }).from(rides).where(inArray(rides.status, [...RIDE_ACTIVE_STATUSES]))),
    ]);
    const inbox = { topups, withdrawals: withdrawalsPending, drivers: driversPending, sos, liveRides };
    const [people, merchants, ordersSection, subscriptions, money] = await Promise.all([
      when(can('users.view'), () => this.people()),
      when(can('businesses.view'), () => this.merchants()),
      when(can('insights.view'), () => this.orders()),
      when(can('subscriptions.view'), () => this.subscriptions()),
      when(can('finance.view'), async () => {
        const o = await this.finance.overview();
        return { cashOnHand: o.cashOnHand, totalDue: o.totalDue };
      }),
    ]);
    return { role: user.role, permissions: platformPermissionsOf(user), people, merchants, orders: ordersSection, subscriptions, money, inbox };
  }

  private async people() {
    const [row] = await this.db
      .select({
        users: count,
        new7d: sql<number>`count(*) filter (where ${users.createdAt} > now() - interval '7 days')::int`,
        staff: sql<number>`count(*) filter (where ${users.role} not in ('citizen', 'courier'))::int`,
      })
      .from(users);
    return row!;
  }

  private async merchants() {
    const [row] = await this.db
      .select({
        active: sql<number>`count(*) filter (where ${businesses.status} = 'active')::int`,
        pendingReview: sql<number>`count(*) filter (where ${businesses.status} = 'pending_review')::int`,
        paying: sql<number>`count(*) filter (where ${businesses.plan} <> 'free' and ${businesses.planExpiresAt} > now())::int`,
        newThisWeek: sql<number>`count(*) filter (where ${businesses.createdAt} > now() - interval '7 days')::int`,
      })
      .from(businesses);
    return row!;
  }

  private async orders() {
    const day = sql<string>`to_char(${orders.createdAt} at time zone 'Asia/Damascus', 'YYYY-MM-DD')`;
    const rows = await this.db
      .select({ day, orders: count, gmv: sql<number>`coalesce(sum(${orders.total}) filter (where ${inArray(orders.status, [...COMPLETED])}), 0)::bigint` })
      .from(orders)
      .where(gte(orders.createdAt, sql`now() - interval '14 days'`))
      .groupBy(day);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' });
    const perDay = Array.from({ length: 14 }, (_, i) => {
      const d = fmt.format(new Date(Date.now() - (13 - i) * 86_400_000));
      return { day: d, orders: byDay.get(d)?.orders ?? 0 };
    });
    const last7 = perDay.slice(7).map((d) => d.day);
    return {
      today: perDay[13]!.orders,
      week: perDay.slice(7).reduce((s, d) => s + d.orders, 0),
      gmv7d: rows.filter((r) => last7.includes(r.day)).reduce((s, r) => s + Number(r.gmv), 0),
      perDay,
    };
  }

  private async subscriptions() {
    const [[pending], [revenue], [expiring]] = await Promise.all([
      this.db.select({ n: count }).from(subscriptionRequests).where(eq(subscriptionRequests.status, 'pending')),
      this.db.select({ n: sql<number>`coalesce(sum(${planPayments.amount}), 0)::bigint` }).from(planPayments).where(gte(planPayments.createdAt, sql`now() - interval '30 days'`)),
      this.db
        .select({ n: count })
        .from(businesses)
        .where(and(ne(businesses.plan, 'free'), sql`${businesses.planExpiresAt} between now() and now() + interval '7 days'`)),
    ]);
    return { pendingRequests: pending!.n, revenue30d: Number(revenue!.n), expiringSoon: expiring!.n };
  }

  async merchant(id: string): Promise<AdminMerchantRow> {
    const [row] = await this.merchantsList({ limit: 1 }, id);
    if (!row) throw new NotFoundError('النشاط التجاري');
    return row;
  }

  async merchantsList(q: AdminMerchantQuery, id?: string): Promise<AdminMerchantRow[]> {
    const conditions: SQL[] = [];
    if (id) conditions.push(eq(businesses.id, id));
    if (q.status) conditions.push(eq(businesses.status, q.status));
    if (q.plan === 'free') conditions.push(or(eq(businesses.plan, 'free'), sql`${businesses.planExpiresAt} is null or ${businesses.planExpiresAt} <= now()`)!);
    else if (q.plan) conditions.push(and(eq(businesses.plan, q.plan), sql`${businesses.planExpiresAt} > now()`)!);
    if (q.q) {
      const like = `%${q.q.replace(/[%_]/g, '')}%`;
      conditions.push(or(ilike(businesses.name, like), ilike(businesses.phone, like), ilike(businesses.slug, like))!);
    }
    const owner = this.db
      .select({ businessId: businessMembers.businessId, name: users.name, phone: users.phone })
      .from(businessMembers)
      .innerJoin(users, eq(users.id, businessMembers.userId))
      .where(eq(businessMembers.role, 'owner'))
      .as('owner');
    const rows = await this.db
      .selectDistinctOn([businesses.createdAt, businesses.id], { b: businesses, ownerName: owner.name, ownerPhone: owner.phone })
      .from(businesses)
      .leftJoin(owner, eq(owner.businessId, businesses.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(businesses.createdAt), desc(businesses.id))
      .limit(q.limit);
    const now = new Date();
    return rows.map(({ b, ownerName, ownerPhone }) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      vertical: b.vertical,
      status: b.status,
      phone: b.phone,
      logoUrl: b.logoUrl,
      plan: b.plan,
      effectivePlan: effectivePlan(b.plan, b.planExpiresAt, now).id,
      planExpiresAt: b.planExpiresAt?.toISOString() ?? null,
      isFeatured: !!b.featuredUntil && b.featuredUntil > now,
      isVerified: b.verifiedAt !== null,
      owner: ownerPhone ? { name: ownerName, phone: ownerPhone } : null,
      createdAt: b.createdAt.toISOString(),
    }));
  }

  async usersList(q: AdminUserQuery): Promise<AdminUserRow[]> {
    const conditions: SQL[] = [];
    if (q.role === 'team') conditions.push(sql`${users.role} <> 'citizen'`);
    else if (q.role) conditions.push(eq(users.role, q.role));
    if (q.q) {
      const digits = q.q.replace(/\D/g, '').replace(/^0+/, '');
      const name = `%${q.q.replace(/[%_]/g, '')}%`;
      conditions.push(digits.length >= 3 ? or(ilike(users.phone, `%${digits}%`), ilike(users.name, name))! : ilike(users.name, name));
    }
    const rows = await this.db
      .select({
        u: users,
        businesses: sql<number>`(select count(*) from ${businessMembers} where ${businessMembers.userId} = ${users.id})::int`,
      })
      .from(users)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(q.limit);
    return rows.map(({ u, businesses: n }) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      role: u.role,
      permissions: u.permissions,
      businesses: n,
      lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    }));
  }

  async audit(q: AuditQuery): Promise<AuditRow[]> {
    const rows = await this.db
      .select({ a: auditLogs, actorName: users.name, actorPhone: users.phone, businessName: businesses.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .leftJoin(businesses, eq(businesses.id, auditLogs.businessId))
      .where(
        and(
          q.before ? lt(auditLogs.id, q.before) : undefined,
          q.action ? (q.action.endsWith('.') ? ilike(auditLogs.action, `${q.action.replace(/[%_]/g, '')}%`) : eq(auditLogs.action, q.action)) : undefined,
          q.entityId ? eq(auditLogs.entityId, q.entityId) : undefined,
        ),
      )
      .orderBy(desc(auditLogs.id))
      .limit(q.limit);
    return rows.map(({ a, actorName, actorPhone, businessName }) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      businessName,
      actor: actorPhone ? { name: actorName, phone: actorPhone } : null,
      changes: a.changes ?? null,
      createdAt: a.createdAt.toISOString(),
    }));
  }
}
