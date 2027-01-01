import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminCourier,
  COURIER_FRESH_SECONDS,
  type CourierApplyInput,
  type CourierHome,
  type CourierPingInput,
  type CourierProfile,
  type CourierSettleInput,
  type CourierStats,
  type CourierStatus,
  type CourierUpdateInput,
  type DeliveryTask,
  hasPlatformPermission,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { startOfDay } from '../../common/day';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { couriers, deliveryTasks, users } from '../../infrastructure/database/schema';
import { RealtimePublisher } from '../../infrastructure/realtime/realtime.module';
import { CitiesService } from '../cities/cities.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { ErrandMoneyService } from '../wallet/errand-money.service';
import { LedgerService } from '../wallet/ledger.service';
import { assertTrustedPhone } from '../users/users.service';
import { DeliveryService } from './delivery.service';
import { average, courierLoad, type CourierRow, taskView } from './delivery.views';
import { DispatchService } from './dispatch.service';

const IN_HAND = ['assigned', 'picked_up'] as const;
const isFresh = (c: Pick<CourierRow, 'lastSeenAt'>) => !!c.lastSeenAt && Date.now() - c.lastSeenAt.getTime() < COURIER_FRESH_SECONDS * 1000;

/** The people who deliver: joining, being online, their day, their cash, and the desk that manages them. */
@Injectable()
export class CouriersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly dispatch: DispatchService,
    private readonly delivery: DeliveryService,
    private readonly cities: CitiesService,
    private readonly ledger: LedgerService,
    private readonly errandMoney: ErrandMoneyService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
  ) {}

  private async row(userId: string, db: DbExecutor = this.db): Promise<CourierRow | null> {
    const [c] = await db.select().from(couriers).where(eq(couriers.userId, userId));
    return c ?? null;
  }

  /** Someone staff made a courier by hand works right away: the role is the approval. */
  async ensure(user: AuthUser): Promise<CourierRow> {
    const found = await this.row(user.id);
    if (found) return found;
    if (!hasPlatformPermission(user, 'delivery.work')) throw new ForbiddenError('انضم كمندوب أولاً');
    await this.enrol(this.db, user.id, null);
    return (await this.row(user.id))!;
  }

  /** Makes this person an approved courier (used when staff grant the role). */
  async enrol(db: DbExecutor, userId: string, reviewedById: string | null): Promise<void> {
    const s = await this.dispatch.settings();
    const [u] = await db.select({ cityId: users.cityId }).from(users).where(eq(users.id, userId));
    const cityId = u?.cityId ?? (await this.cities.list())[0]!.id;
    await db
      .insert(couriers)
      .values({ userId, cityId, status: 'approved', cashLimit: s.cashLimit, reviewedById })
      .onConflictDoUpdate({ target: couriers.userId, set: { status: 'approved', reviewedById } });
  }

  async apply(user: AuthUser, input: CourierApplyInput): Promise<CourierHome> {
    const existing = await this.row(user.id);
    if (existing && (existing.status === 'approved' || existing.status === 'suspended')) throw new ConflictError('حسابك كمندوب مسجّل؛ لتغيير بياناتك تواصل مع الدعم', 'COURIER_EXISTS');
    const [city, s] = await Promise.all([this.cities.getBySlug(input.citySlug), this.dispatch.settings()]);
    const fields = { cityId: city.id, vehicle: input.vehicle, plate: input.plate ?? null, photoUrl: input.photoUrl ?? null, status: 'pending' as const, note: null };
    await this.db.insert(couriers).values({ userId: user.id, cashLimit: s.cashLimit, ...fields }).onConflictDoUpdate({ target: couriers.userId, set: fields });
    return this.home(user);
  }

  async home(user: AuthUser): Promise<CourierHome> {
    await this.dispatch.wake();
    const c = (await this.row(user.id)) ?? (hasPlatformPermission(user, 'delivery.work') ? await this.ensure(user) : null);
    const tasks = await this.delivery.tasksOf(user.id);
    if (!c) return { courier: null, offers: [], tasks, open: 0 };
    const [offers, open, profile] = await Promise.all([
      c.status === 'approved' ? this.dispatch.offersOf(user.id) : [],
      c.status === 'approved' ? this.dispatch.openTasks(c.cityId, 20) : [],
      this.profile(c),
    ]);
    return { courier: profile, offers, tasks, open: open.length };
  }

  private async profile(c: CourierRow): Promise<CourierProfile> {
    const [wallet, [today]] = await Promise.all([
      this.ledger.balance(this.db, { user: c.userId }),
      this.db
        .select({ trips: sql<number>`count(*)::int`, earned: sql<number>`coalesce(sum(${deliveryTasks.fee} - ${deliveryTasks.commission}), 0)::float8` })
        .from(deliveryTasks)
        .where(and(eq(deliveryTasks.courierId, c.userId), eq(deliveryTasks.status, 'delivered'), eq(deliveryTasks.provider, 'dari'), gte(deliveryTasks.completedAt, startOfDay()))),
    ]);
    return { ...this.card(c), balance: wallet.balance, today: today ?? { trips: 0, earned: 0 } };
  }

  private card(c: CourierRow): Omit<CourierProfile, 'balance' | 'today'> {
    return {
      status: c.status,
      note: c.note,
      vehicle: c.vehicle,
      plate: c.plate,
      photoUrl: c.photoUrl,
      online: c.online && isFresh(c),
      rating: average(c.ratingSum, c.ratingCount),
      trips: c.trips,
      cashMode: c.cashMode,
      cashLimit: c.cashLimit,
    };
  }

  /** The phone's heartbeat. Customers waiting for this courier see the dot move. */
  async ping(user: AuthUser, input: CourierPingInput): Promise<{ online: boolean }> {
    const c = await this.row(user.id);
    const at = { courierLat: input.lat, courierLng: input.lng, courierSeenAt: new Date() };
    let online = false;
    if (c) {
      if (input.online && c.status !== 'approved') throw new ForbiddenError(c.status === 'pending' ? 'طلبك قيد المراجعة' : 'حسابك كمندوب غير مفعّل');
      online = (input.online ?? c.online) && c.status === 'approved';
      await this.db.update(couriers).set({ lat: input.lat, lng: input.lng, lastSeenAt: new Date(), online }).where(eq(couriers.userId, user.id));
    }
    const moving = await this.db
      .update(deliveryTasks)
      .set(at)
      .where(and(eq(deliveryTasks.courierId, user.id), inArray(deliveryTasks.status, [...IN_HAND])))
      .returning({ id: deliveryTasks.id, requesterId: deliveryTasks.requesterId });
    if (!c && !moving.length) throw new ForbiddenError('انضم كمندوب أولاً');
    await Promise.all(moving.map((t) => this.realtime.publish([t.requesterId], { type: 'delivery.location', data: { taskId: t.id, lat: input.lat, lng: input.lng } }).catch(() => undefined)));
    if (online && !c!.online) await this.dispatch.wake();
    return { online };
  }

  async goOffline(user: AuthUser): Promise<void> {
    await this.db.update(couriers).set({ online: false }).where(eq(couriers.userId, user.id));
  }

  async board(user: AuthUser, citySlug: string, limit: number): Promise<DeliveryTask[]> {
    await this.ensure(user);
    await this.dispatch.wake();
    const city = await this.cities.getBySlug(citySlug);
    return (await this.dispatch.openTasks(city.id, limit)).map((t) => taskView({ t, c: null, courierName: null, courierPhone: null }));
  }

  /** Earnings and quality over the last days. */
  async stats(user: AuthUser, days: number): Promise<CourierStats> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [row] = await this.db
      .select({
        delivered: sql<number>`count(*) filter (where ${deliveryTasks.status} = 'delivered')::int`,
        failed: sql<number>`count(*) filter (where ${deliveryTasks.status} = 'failed')::int`,
        active: sql<number>`count(*) filter (where ${deliveryTasks.status} in ('assigned','picked_up'))::int`,
        earnings: sql<number>`coalesce(sum(${deliveryTasks.fee} - ${deliveryTasks.commission}) filter (where ${deliveryTasks.status} = 'delivered' and ${deliveryTasks.provider} = 'dari'), 0)::float8`,
        avgMinutes: sql<number | null>`(avg(extract(epoch from (${deliveryTasks.completedAt} - ${deliveryTasks.assignedAt})) / 60) filter (where ${deliveryTasks.status} = 'delivered'))::float8`,
      })
      .from(deliveryTasks)
      .where(and(eq(deliveryTasks.courierId, user.id), gte(deliveryTasks.createdAt, since)));
    const r = row!;
    const ended = r.delivered + r.failed;
    return {
      periodDays: days,
      delivered: r.delivered,
      failed: r.failed,
      active: r.active,
      earnings: r.earnings,
      averageMinutes: r.avgMinutes === null ? null : Math.round(r.avgMinutes),
      successRate: ended ? Math.round((r.delivered / ended) * 100) / 100 : null,
    };
  }

  // ── The desk ─────────────────────────────────────────────────────────────────────────────────

  async list(status?: CourierStatus, userId?: string): Promise<AdminCourier[]> {
    const rows = await this.db
      .select({ c: couriers, ...courierLoad, name: users.name, phone: users.phone, verifiedAt: users.phoneVerifiedAt })
      .from(couriers)
      .innerJoin(users, eq(users.id, couriers.userId))
      .where(and(status ? eq(couriers.status, status) : undefined, userId ? eq(couriers.userId, userId) : undefined))
      .orderBy(asc(couriers.status), desc(couriers.online), desc(couriers.lastSeenAt))
      .limit(300);
    return rows.map(({ c, active, balance, name, phone, verifiedAt }) => ({
      ...this.card(c),
      userId: c.userId,
      name,
      phone,
      verified: verifiedAt !== null,
      balance,
      active,
      location: c.lat !== null && c.lng !== null && isFresh(c) ? { lat: c.lat, lng: c.lng } : null,
      lastSeenAt: c.lastSeenAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  /** Approval, and how this courier handles cash. */
  async update(staff: AuthUser, userId: string, input: CourierUpdateInput): Promise<AdminCourier> {
    const before = await this.row(userId);
    if (!before) throw new NotFoundError('المندوب');
    const stopped = input.status !== undefined && input.status !== 'approved';
    await this.db.transaction(async (tx) => {
      await tx
        .update(couriers)
        .set({ ...input, ...(input.status && { reviewedById: staff.id, note: input.note || null }), ...(stopped && { online: false }) })
        .where(eq(couriers.userId, userId));
      if (input.status === 'approved') {
        // He will see customers' names and phones: his own number must be proven first.
        await assertTrustedPhone(tx, userId);
        // The role opens the courier's pages; staff who also deliver keep their own.
        await tx.update(users).set({ role: 'courier' }).where(and(eq(users.id, userId), eq(users.role, 'citizen')));
      }
      await this.audit.record(tx, { actorId: staff.id, action: input.status ? `courier.${input.status}` : 'courier.updated', entityType: 'user', entityId: userId, changes: input });
    });
    if (input.status && input.status !== before.status) {
      const title = { approved: 'أهلاً بك مندوباً في داري', rejected: 'لم يُقبل طلب الانضمام', suspended: 'أُوقف حسابك كمندوب' }[input.status];
      await this.notifications.notify([
        { userId, type: 'courier.review', title, body: input.note || (input.status === 'approved' ? 'افتح صفحة المندوب وفعّل «متصل» لتصلك التوصيلات.' : 'تواصل مع الدعم للتفاصيل.'), data: { href: '/courier' } },
      ]);
    }
    return (await this.list(undefined, userId))[0]!;
  }

  /** The courier brought Dari's cash to the office. */
  async settle(staff: AuthUser, userId: string, input: CourierSettleInput): Promise<AdminCourier> {
    if (!(await this.row(userId))) throw new NotFoundError('المندوب');
    const balance = await this.db.transaction(async (tx) => {
      const after = await this.errandMoney.handOver(tx, userId, input.amount, input.key, staff.id);
      await this.audit.record(tx, { actorId: staff.id, action: 'courier.cash_received', entityType: 'user', entityId: userId, changes: { amount: input.amount } });
      return after;
    });
    await this.notifications.notify([
      { userId, type: 'wallet.credit', title: 'استلمت داري النقد منك', body: `${money(input.amount)}. ${balance < 0 ? `بقي عليك ${money(-balance)}` : `رصيدك الآن ${money(balance)}`}`, data: { href: '/courier' } },
    ]);
    return (await this.list(undefined, userId))[0]!;
  }
}
