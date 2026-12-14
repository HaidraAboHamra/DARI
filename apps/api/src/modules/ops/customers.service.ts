import { Inject, Injectable } from '@nestjs/common';
import { type AdminCustomer, hasPlatformPermission, isStaff, platformPermissionsOf } from '@dari/contracts';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import { DB, DB_READ, type Database } from '../../infrastructure/database/database.module';
import { businesses, businessMembers, drivers, orders, rides, sessions, supportTickets, users } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { LedgerService } from '../wallet/ledger.service';
import { AdminOrdersService } from './admin-orders.service';
import { notesOn } from './notes';
import { CANCELLED, COMPLETED } from './order-groups';
import { SupportService } from './support.service';

/** A person's full file for staff: what they did, what they hold, and the controls to stop them. */
@Injectable()
export class CustomersService {
  constructor(
    @Inject(DB_READ) private readonly read: Database,
    @Inject(DB) private readonly db: Database,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly orders: AdminOrdersService,
    private readonly support: SupportService,
  ) {}

  async get(id: string): Promise<AdminCustomer> {
    const [u] = await this.read.select().from(users).where(eq(users.id, id));
    if (!u || u.deletedAt) throw new NotFoundError('المستخدم');
    const [[o], [r], [t], wallet, driver, biz, recentOrders, recentRides, tickets, sess, notes] = await Promise.all([
      this.read
        .select({
          orders: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${inArray(orders.status, [...COMPLETED])})::int`,
          cancelled: sql<number>`count(*) filter (where ${inArray(orders.status, [...CANCELLED])})::int`,
          spent: sql<string>`coalesce(sum(${orders.total}) filter (where ${inArray(orders.status, [...COMPLETED])}), 0)`,
        })
        .from(orders)
        .where(eq(orders.customerId, id)),
      this.read
        .select({
          rides: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) filter (where ${rides.status} = 'completed')::int`,
          cancelled: sql<number>`count(*) filter (where ${rides.status} = 'cancelled' and ${rides.cancelledBy} = 'rider')::int`,
          fares: sql<string>`coalesce(sum(${rides.fare}) filter (where ${rides.status} = 'completed'), 0)`,
        })
        .from(rides)
        .where(eq(rides.riderId, id)),
      this.read.select({ n: sql<number>`count(*)::int` }).from(supportTickets).where(eq(supportTickets.openedById, id)),
      this.ledger.balance(this.read, { user: id }).catch(() => ({ balance: 0 })),
      this.read.select().from(drivers).where(eq(drivers.userId, id)),
      this.read
        .select({ id: businesses.id, name: businesses.name, role: businessMembers.role })
        .from(businessMembers)
        .innerJoin(businesses, eq(businesses.id, businessMembers.businessId))
        .where(eq(businessMembers.userId, id)),
      this.orders.list({ filter: 'all', customerId: id, limit: 10 }),
      this.read.select().from(rides).where(eq(rides.riderId, id)).orderBy(desc(rides.id)).limit(10),
      this.support.list({ status: 'all', limit: 10 }, id),
      this.read.select().from(sessions).where(eq(sessions.userId, id)).orderBy(desc(sessions.lastUsedAt)).limit(10),
      notesOn(this.read, 'user', id),
    ]);
    const flags: string[] = [];
    if (u.suspendedAt) flags.push('الحساب موقوف');
    if (o!.orders >= 4 && o!.cancelled / o!.orders >= 0.5) flags.push(`ألغى ${o!.cancelled} من ${o!.orders} طلبات`);
    if (r!.rides >= 4 && r!.cancelled / r!.rides >= 0.5) flags.push(`ألغى ${r!.cancelled} من ${r!.rides} مشاوير`);
    if (t!.n >= 5) flags.push(`فتح ${t!.n} تذاكر دعم`);
    if (wallet.balance < 0) flags.push('رصيد المحفظة سالب');
    const d = driver[0];
    const now = new Date();
    return {
      id: u.id,
      name: u.name,
      phone: u.phone,
      role: u.role,
      createdAt: u.createdAt.toISOString(),
      lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
      suspendedAt: u.suspendedAt?.toISOString() ?? null,
      suspendReason: u.suspendReason,
      walletBalance: wallet.balance,
      stats: {
        orders: o!.orders,
        completedOrders: o!.completed,
        cancelledOrders: o!.cancelled,
        spent: Number(o!.spent) + Number(r!.fares),
        rides: r!.rides,
        ridesCompleted: r!.completed,
        ridesCancelled: r!.cancelled,
        tickets: t!.n,
      },
      flags,
      driver: d ? { status: d.status, plate: d.plate, vehicleType: d.vehicleType, rating: d.ratingCount ? Math.round((d.ratingSum / d.ratingCount) * 10) / 10 : null } : null,
      businesses: biz,
      recentOrders: recentOrders.items,
      recentRides: recentRides.map((x) => ({ id: x.id, status: x.status, fare: x.fare, pickup: x.pickupText, dropoff: x.dropoffText, createdAt: x.createdAt.toISOString() })),
      tickets: tickets.items,
      sessions: sess.map((s) => ({ id: s.id, device: s.deviceName, ip: s.ip, createdAt: s.createdAt.toISOString(), lastUsedAt: s.lastUsedAt.toISOString(), active: !s.revokedAt && s.expiresAt > now })),
      staffNotes: notes,
    };
  }

  /** Block an account: it is signed out everywhere and cannot sign in again until reactivated. */
  async suspend(staff: AuthUser, id: string, reason: string): Promise<void> {
    if (id === staff.id) throw new ConflictError('لا يمكنك إيقاف حسابك', 'SELF');
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, id)).for('update');
      if (!u || u.deletedAt) throw new NotFoundError('المستخدم');
      // Staff accounts are a matter for whoever manages access, and never someone who holds more.
      if (isStaff(u)) {
        if (!hasPlatformPermission(staff, 'users.roles')) throw new ForbiddenError('إيقاف حساب موظف يحتاج صلاحية إدارة الموظفين');
        const mine = new Set(platformPermissionsOf(staff));
        if (platformPermissionsOf(u).some((p) => !mine.has(p))) throw new ForbiddenError('لا يمكنك إيقاف موظف يملك صلاحيات أكثر منك');
      }
      await tx.update(users).set({ suspendedAt: new Date(), suspendReason: reason }).where(eq(users.id, id));
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      await tx.update(drivers).set({ online: false }).where(eq(drivers.userId, id));
      await this.audit.record(tx, { actorId: staff.id, action: 'user.suspended', entityType: 'user', entityId: id, changes: { reason } });
    });
  }

  async reactivate(staff: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [u] = await tx.update(users).set({ suspendedAt: null, suspendReason: null }).where(eq(users.id, id)).returning({ id: users.id });
      if (!u) throw new NotFoundError('المستخدم');
      await this.audit.record(tx, { actorId: staff.id, action: 'user.reactivated', entityType: 'user', entityId: id });
    });
  }

  /** Sign a person out of every device (lost phone, shared account…). */
  async signOutEverywhere(staff: AuthUser, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(sessions).set({ revokedAt: sql`now()` }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      await this.audit.record(tx, { actorId: staff.id, action: 'user.sessions_revoked', entityType: 'user', entityId: id });
    });
  }
}
