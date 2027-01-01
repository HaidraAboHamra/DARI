import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BUSY_PENALTY_KM,
  cashExposure,
  COURIER_FRESH_SECONDS,
  courierCommission,
  type CourierOffer,
  DEFAULT_DELIVERY_SETTINGS,
  type DeliverySettings,
  dispatchRadius,
  OFFER_RETRY_SECONDS,
  payAtPickup,
  roadKm,
  UNKNOWN_TRIP_KM,
} from '@dari/contracts';
import { DELIVERY_TYPE_LABEL, money } from '@dari/contracts/i18n';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { holdsPermission } from '../../common/auth/staff-holding';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { businesses, couriers, deliveryOffers, deliveryTasks, orders, users } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';
import { courierLoad, type CourierRow, type TaskRow } from './delivery.views';

export const DELIVERY_SETTINGS_KEY = 'delivery';
/** One dispatcher at a time, whoever wakes it (the worker's clock or a courier opening the app). */
const DISPATCH_LOCK = 7_302_026;
const BATCH = 50;

interface Candidate {
  c: CourierRow;
  active: number;
  owing: number;
  balance: number;
}
type Asked = Pick<typeof deliveryOffers.$inferSelect, 'taskId' | 'courierId' | 'status' | 'answeredAt'>;

/** Dari cash this courier may still take on. */
const cashRoom = (k: Candidate) => k.c.cashLimit + k.balance - k.owing;
const exposureOf = (t: TaskRow, k: Candidate) => cashExposure({ ...t, isOrder: t.orderId !== null }, k.c.cashMode);

/**
 * Automatic dispatch (docs/DELIVERY.md): each waiting delivery is offered to the nearest free
 * courier, moves on when he declines or does not answer, and opens to everyone when nobody near
 * takes it. Offers live in the database, so a restart loses nothing.
 */
@Injectable()
export class DispatchService {
  private readonly logger = new Logger(DispatchService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settingsStore: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  settings(): Promise<DeliverySettings> {
    return this.settingsStore.get(DELIVERY_SETTINGS_KEY, DEFAULT_DELIVERY_SETTINGS);
  }

  saveSettings(staff: AuthUser, value: DeliverySettings): Promise<DeliverySettings> {
    return this.settingsStore.set(DELIVERY_SETTINGS_KEY, value, staff.id);
  }

  /** One round: closes unanswered offers and asks the next courier. Returns how many were asked. */
  async tick(): Promise<number> {
    const s = await this.settings();
    const round = await this.db.transaction(async (tx) => {
      const { rows } = await tx.execute<{ ok: boolean }>(sql`select pg_try_advisory_xact_lock(${DISPATCH_LOCK}) as ok`);
      if (!rows[0]?.ok) return null;
      await tx
        .update(deliveryOffers)
        .set({ status: 'expired', answeredAt: new Date() })
        .where(and(eq(deliveryOffers.status, 'offered'), lte(deliveryOffers.expiresAt, sql`now()`)));
      const waiting = await tx
        .select()
        .from(deliveryTasks)
        .where(
          and(
            eq(deliveryTasks.status, 'requested'),
            eq(deliveryTasks.provider, 'dari'),
            lte(deliveryTasks.dispatchAt, sql`now()`),
            sql`not exists (select 1 from delivery_offers o where o.task_id = ${deliveryTasks.id} and o.status = 'offered')`,
          ),
        )
        .orderBy(deliveryTasks.dispatchAt)
        .limit(BATCH)
        .for('update', { skipLocked: true });
      if (!waiting.length) return null;

      const [free, asked] = await Promise.all([this.freeCouriers(tx), this.askedFor(tx, waiting.map((t) => t.id))]);
      const offers: { courierId: string; task: TaskRow; offerId: string }[] = [];
      const opened: TaskRow[] = [];
      const alerts: TaskRow[] = [];
      for (const task of waiting) {
        const age = (Date.now() - task.dispatchAt.getTime()) / 1000;
        const { pick, others } = this.nearest(task, free, asked, dispatchRadius(age, s), s);
        if (pick) {
          const [offer] = await tx
            .insert(deliveryOffers)
            .values({ taskId: task.id, courierId: pick.k.c.userId, km: pick.km, expiresAt: new Date(Date.now() + s.offerSeconds * 1000) })
            .onConflictDoNothing()
            .returning({ id: deliveryOffers.id });
          if (offer) {
            offers.push({ courierId: pick.k.c.userId, task, offerId: offer.id });
            free.splice(free.indexOf(pick.k), 1);
          }
        } else if (!task.openedAt && (!others || age >= s.stepSeconds * s.radiiKm.length)) {
          await tx.update(deliveryTasks).set({ openedAt: new Date() }).where(eq(deliveryTasks.id, task.id));
          opened.push(task);
        }
        if (!task.alertedAt && age >= s.alertMinutes * 60) {
          await tx.update(deliveryTasks).set({ alertedAt: new Date() }).where(eq(deliveryTasks.id, task.id));
          alerts.push(task);
        }
      }
      return { offers, opened, alerts };
    });
    if (!round) return 0;

    await this.notifications.nudge(
      round.offers.map(({ courierId, task, offerId }) => ({
        userId: courierId,
        type: 'delivery.offer',
        title: 'توصيلة جديدة لك',
        body: `${task.itemDescription ?? DELIVERY_TYPE_LABEL[task.type]} · أجرتك ${money(task.fee - task.commission)}`,
        data: { offerId, taskId: task.id, href: '/courier' },
      })),
    );
    if (round.opened.length) await this.announce();
    if (round.alerts.length) await this.alertStaff(round.alerts);
    return round.offers.length;
  }

  /** Wakes the dispatcher without making the caller wait for its mistakes. */
  async wake(): Promise<void> {
    await this.tick().catch((err: unknown) => this.logger.error({ err }, 'dispatch round failed'));
  }

  private async freeCouriers(tx: DbExecutor): Promise<Candidate[]> {
    return tx
      .select({ c: couriers, ...courierLoad })
      .from(couriers)
      .innerJoin(users, and(eq(users.id, couriers.userId), isNull(users.deletedAt), isNull(users.suspendedAt)))
      .where(
        and(
          eq(couriers.status, 'approved'),
          eq(couriers.online, true),
          gt(couriers.lastSeenAt, sql`now() - make_interval(secs => ${COURIER_FRESH_SECONDS})`),
          sql`not exists (select 1 from delivery_offers o where o.courier_id = ${couriers.userId} and o.status = 'offered')`,
        ),
      );
  }

  private askedFor(tx: DbExecutor, taskIds: string[]): Promise<Asked[]> {
    return tx
      .select({ taskId: deliveryOffers.taskId, courierId: deliveryOffers.courierId, status: deliveryOffers.status, answeredAt: deliveryOffers.answeredAt })
      .from(deliveryOffers)
      .where(inArray(deliveryOffers.taskId, taskIds));
  }

  /** The nearest courier inside the circle; `others` tells whether waiting for a wider circle can help. */
  private nearest(task: TaskRow, free: Candidate[], asked: Asked[], radiusKm: number, s: DeliverySettings) {
    const at = task.pickup.location;
    const retryAfter = Date.now() - OFFER_RETRY_SECONDS * 1000;
    const answers = asked.filter((a) => a.taskId === task.id);
    let others = false;
    let pick: { k: Candidate; km: number | null; score: number } | null = null;
    for (const k of free) {
      if (k.c.userId === task.requesterId || k.active >= s.maxActive || exposureOf(task, k) > cashRoom(k)) continue;
      const km = at && k.c.lat !== null && k.c.lng !== null ? roadKm(at, { lat: k.c.lat, lng: k.c.lng }) : null;
      if (km === null && k.c.cityId !== task.cityId) continue;
      if (km !== null && km > s.radiiKm[s.radiiKm.length - 1]!) continue;
      const mine = answers.filter((a) => a.courierId === k.c.userId);
      if (mine.some((a) => a.status === 'declined' || a.status === 'withdrawn')) continue;
      others = true;
      if (mine.some((a) => a.status === 'expired' && a.answeredAt !== null && a.answeredAt.getTime() > retryAfter)) continue;
      if (km !== null && km > radiusKm) continue;
      const score = (km ?? UNKNOWN_TRIP_KM) + k.active * BUSY_PENALTY_KM;
      if (!pick || score < pick.score) pick = { k, km, score };
    }
    return { pick, others };
  }

  private async announce(): Promise<void> {
    const all = await this.db.select({ id: couriers.userId }).from(couriers).where(eq(couriers.status, 'approved'));
    await this.notifications.ping(all.map((c) => c.id), 'delivery.available');
  }

  private async alertStaff(tasks: TaskRow[]): Promise<void> {
    const staff = await this.db.select({ id: users.id }).from(users).where(holdsPermission('orders.manage'));
    await this.notifications.notify(
      tasks.flatMap((t) =>
        staff.map((u) => ({
          userId: u.id,
          type: 'delivery.unassigned',
          title: `توصيلة بلا مندوب: ${t.number}`,
          body: 'لم يأخذها أحد حتى الآن. عيّن مندوباً يدوياً أو اتصل بالزبون.',
          data: { taskId: t.id, href: '/admin/deliveries' },
        })),
      ),
    );
  }

  /** The goods are with a courier and the customer is not: a person has to decide. */
  async alertFailed(t: TaskRow, reason: string): Promise<void> {
    const staff = await this.db.select({ id: users.id }).from(users).where(holdsPermission('orders.manage'));
    await this.notifications.notify(staff.map((u) => ({ userId: u.id, type: 'delivery.failed', title: `تعذّر تسليم ${t.number}`, body: `${reason}. الغرض مع المندوب وينتظر قرارك.`, data: { taskId: t.id, href: '/admin/deliveries?filter=failed' } })));
  }

  // ── The courier's answer ─────────────────────────────────────────────────────────────────────

  async offersOf(courierId: string): Promise<CourierOffer[]> {
    const rows = await this.db
      .select({ o: deliveryOffers, t: deliveryTasks, mode: couriers.cashMode })
      .from(deliveryOffers)
      .innerJoin(deliveryTasks, eq(deliveryTasks.id, deliveryOffers.taskId))
      .innerJoin(couriers, eq(couriers.userId, deliveryOffers.courierId))
      .where(and(eq(deliveryOffers.courierId, courierId), eq(deliveryOffers.status, 'offered'), gt(deliveryOffers.expiresAt, sql`now()`)));
    return rows.map(({ o, t, mode }) => ({
      id: o.id,
      type: t.type,
      title: t.itemDescription ?? DELIVERY_TYPE_LABEL[t.type],
      pickup: t.pickup,
      dropoff: t.dropoff,
      payment: t.payment,
      collect: t.collect,
      payAtPickup: payAtPickup({ payment: t.payment, isOrder: t.orderId !== null, goods: t.goods }, mode),
      budget: t.budget,
      earn: t.fee - t.commission,
      pickupKm: o.km,
      tripKm: t.distanceKm,
      readyAt: t.readyAt?.toISOString() ?? null,
      secondsLeft: Math.max(0, Math.round((o.expiresAt.getTime() - Date.now()) / 1000)),
    }));
  }

  /** Lock order everywhere: order, task, offer, courier. */
  async accept(user: AuthUser, offerId: string): Promise<string> {
    const [offer] = await this.db.select().from(deliveryOffers).where(and(eq(deliveryOffers.id, offerId), eq(deliveryOffers.courierId, user.id)));
    if (!offer) throw new NotFoundError('العرض');
    const ended = () => new ConflictError('انتهت مهلة هذا العرض', 'OFFER_ENDED');
    const task = await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.id, offer.taskId)).for('update');
      if (t?.status !== 'requested') throw ended();
      const [taken] = await tx
        .update(deliveryOffers)
        .set({ status: 'accepted', answeredAt: new Date() })
        .where(and(eq(deliveryOffers.id, offerId), eq(deliveryOffers.status, 'offered'), gt(deliveryOffers.expiresAt, sql`now()`)))
        .returning({ id: deliveryOffers.id });
      if (!taken) throw ended();
      return this.take(tx, t, user.id);
    });
    await this.tellAssigned(task);
    return task.id;
  }

  async decline(user: AuthUser, offerId: string): Promise<void> {
    await this.db
      .update(deliveryOffers)
      .set({ status: 'declined', answeredAt: new Date() })
      .where(and(eq(deliveryOffers.id, offerId), eq(deliveryOffers.courierId, user.id), eq(deliveryOffers.status, 'offered')));
    await this.wake();
  }

  /** From the open board: first come, first served, unless it is being offered to someone right now. */
  async claim(user: AuthUser, taskId: string): Promise<string> {
    const task = await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.id, taskId)).for('update');
      const gone = () => new ConflictError('تم استلام المهمة من مندوب آخر أو لم تعد متاحة', 'TASK_TAKEN');
      if (t?.status !== 'requested' || t.provider !== 'dari' || t.requesterId === user.id) throw gone();
      const [open] = await tx.select({ courierId: deliveryOffers.courierId }).from(deliveryOffers).where(and(eq(deliveryOffers.taskId, taskId), eq(deliveryOffers.status, 'offered')));
      if (open && open.courierId !== user.id) throw gone();
      await tx
        .insert(deliveryOffers)
        .values({ taskId, courierId: user.id, status: 'accepted', expiresAt: new Date(), answeredAt: new Date() });
      if (open) await tx.update(deliveryOffers).set({ status: 'withdrawn', answeredAt: new Date() }).where(and(eq(deliveryOffers.taskId, taskId), eq(deliveryOffers.status, 'offered')));
      return this.take(tx, t, user.id);
    });
    await this.tellAssigned(task);
    return task.id;
  }

  /** Puts a locked task in a courier's hands. Staff may go past his limits; the automatic ways may not. */
  async take(tx: DbExecutor, task: TaskRow, courierId: string, byStaff = false): Promise<TaskRow> {
    const s = await this.settings();
    const [k] = await tx.select({ c: couriers, ...courierLoad }).from(couriers).where(eq(couriers.userId, courierId)).for('update', { of: couriers });
    if (!k || k.c.status !== 'approved') throw new ForbiddenError('حساب المندوب غير مفعّل');
    if (!byStaff) {
      if (k.active >= s.maxActive) throw new ConflictError(`معك ${k.active} توصيلات جارية؛ أنهِ إحداها أولاً`, 'COURIER_BUSY');
      if (exposureOf(task, k) > cashRoom(k)) throw new ConflictError('وصلت إلى حدّ النقد المسموح؛ سلّم ما معك لداري أولاً', 'CASH_LIMIT');
    }
    const [row] = await tx
      .update(deliveryTasks)
      .set({
        courierId,
        status: 'assigned',
        provider: 'dari',
        cashMode: k.c.cashMode,
        commission: courierCommission(task.fee, s.commissionBps),
        assignedAt: new Date(),
        arrivedPickupAt: null,
        courierLat: k.c.lat,
        courierLng: k.c.lng,
        courierSeenAt: k.c.lastSeenAt,
      })
      .where(eq(deliveryTasks.id, task.id))
      .returning();
    return row!;
  }

  async tellAssigned(t: TaskRow): Promise<void> {
    const [c] = await this.db.select({ name: users.name }).from(users).where(eq(users.id, t.courierId!));
    const name = (c?.name ?? '').split(' ')[0] || 'المندوب';
    await this.notifications.notify([
      { userId: t.requesterId, type: 'delivery.update', title: `${name} سيوصل ${t.orderId ? 'طلبك' : 'توصيلتك'}`, body: `تابع الطريق على الخريطة · ${t.number}`, data: { taskId: t.id, orderId: t.orderId, href: `/deliveries/${t.id}` } },
    ]);
  }

  /** What nobody near took. */
  openTasks(cityId: string, limit: number) {
    return this.db
      .select()
      .from(deliveryTasks)
      .where(
        and(
          eq(deliveryTasks.cityId, cityId),
          eq(deliveryTasks.status, 'requested'),
          eq(deliveryTasks.provider, 'dari'),
          isNotNull(deliveryTasks.openedAt),
          sql`not exists (select 1 from delivery_offers o where o.task_id = ${deliveryTasks.id} and o.status = 'offered')`,
        ),
      )
      .orderBy(desc(deliveryTasks.id))
      .limit(limit);
  }

  /** The shop behind an order's delivery. */
  async shopOf(orderId: string) {
    const [row] = await this.db
      .select({ id: businesses.id, name: businesses.name, phone: businesses.phone })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .where(eq(orders.id, orderId));
    return row ?? null;
  }
}
