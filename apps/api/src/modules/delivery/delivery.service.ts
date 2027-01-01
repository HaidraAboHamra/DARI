import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminDeliveriesQuery,
  type AdminDelivery,
  courierCommission,
  type CourierStepInput,
  type CourierTask,
  type CreateDeliveryInput,
  DELIVERY_FAIL_LABEL,
  type DeliveryMessage,
  type DeliveryMessageInput,
  type DeliveryRateInput,
  type DeliveryReceiptInput,
  type DeliveryResolveInput,
  type DeliverySettings,
  type DeliveryTask,
  type DeliveryTrack,
  DISPATCH_LEAD_MINUTES,
  type ErrandQuote,
  type ErrandQuoteInput,
  hasPlatformPermission,
  isLiveDelivery,
  maskName,
  needsDeliveryCode,
  NO_ANSWER_WAIT_MINUTES,
  type OrderDeliveryInput,
  type Page,
  quoteDelivery,
  roadKm,
  shopGoods,
  TRACK_LINK_HOURS,
  travelMinutes,
  UNKNOWN_TRIP_KM,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { and, desc, eq, gt, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { newReference } from '../../common/reference';
import { assertAhead } from '../../common/schedule';
import { DB, type Database, type DbExecutor, type Transaction } from '../../infrastructure/database/database.module';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';
import { businesses, businessMembers, couriers, deliveryMessages, deliveryOffers, deliveryTasks, orderItems, orders, users } from '../../infrastructure/database/schema';
import { RealtimePublisher } from '../../infrastructure/realtime/realtime.module';
import { CitiesService, cityPricing } from '../cities/cities.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { NotificationsService, type NewNotification } from '../notifications/notifications.service';
import { OrderDeliveryService } from '../orders/order-delivery.service';
import { OrdersService } from '../orders/orders.service';
import { AuditService } from '../platform/audit.service';
import { OutboxService } from '../platform/outbox.service';
import { ErrandMoneyService } from '../wallet/errand-money.service';
import { LedgerService } from '../wallet/ledger.service';
import { ReferralService } from '../wallet/referral.service';
import { courierCard, courierTaskView, etaOf, type TaskJoined, type TaskParties, type TaskRow, tasksWithCourier, taskView } from './delivery.views';
import { DispatchService } from './dispatch.service';

/** Errands one person may have under way at the same time. */
const MAX_LIVE_ERRANDS = 3;
const minutesAgo = (d: Date) => Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
const newCode = () => String(randomInt(0, 10_000)).padStart(4, '0');
const newToken = () => randomBytes(12).toString('base64url');

/**
 * Deliveries from the request to the rating (docs/DELIVERY.md): an order on its way, a parcel, or
 * something to buy. Who carries it is decided by DispatchService; the money by the wallet module.
 */
@Injectable()
export class DeliveryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly cities: CitiesService,
    private readonly orders: OrdersService,
    private readonly orderDelivery: OrderDeliveryService,
    private readonly dispatch: DispatchService,
    private readonly access: BusinessAccessService,
    private readonly errandMoney: ErrandMoneyService,
    private readonly ledger: LedgerService,
    private readonly referrals: ReferralService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
  ) {}

  // ── Asking for something ─────────────────────────────────────────────────────────────────────

  async quote(user: AuthUser, input: ErrandQuoteInput): Promise<ErrandQuote> {
    const [city, s, { balance }] = await Promise.all([this.cities.getBySlug(input.citySlug), this.dispatch.settings(), this.ledger.balance(this.db, { user: user.id })]);
    const pricing = cityPricing(city.config);
    const q = input.pickup && input.dropoff ? quoteDelivery(pricing, input.pickup, input.dropoff) : null;
    const near = await this.db
      .select({ lat: couriers.lat, lng: couriers.lng })
      .from(couriers)
      .where(and(eq(couriers.cityId, city.id), eq(couriers.status, 'approved'), eq(couriers.online, true), gt(couriers.lastSeenAt, sql`now() - interval '2 minutes'`)));
    const widest = s.radiiKm[s.radiiKm.length - 1]!;
    const from = input.pickup ?? input.dropoff;
    return {
      fee: q?.fee ?? pricing.baseFee,
      distanceKm: q?.distanceKm ?? null,
      deliverable: q?.deliverable ?? true,
      maxKm: pricing.maxKm,
      maxBudget: await this.maxBudget(user.id, s),
      walletBalance: balance,
      nearby: near.filter((c) => !from || (c.lat !== null && c.lng !== null && roadKm(from, { lat: c.lat, lng: c.lng }) <= widest)).length,
    };
  }

  /** Someone nobody has delivered to yet starts with a smaller budget: the courier pays first. */
  private async maxBudget(userId: string, s: DeliverySettings): Promise<number> {
    const [done] = await this.db.select({ id: deliveryTasks.id }).from(deliveryTasks).where(and(eq(deliveryTasks.requesterId, userId), eq(deliveryTasks.status, 'delivered'))).limit(1);
    return done ? s.maxBudget : Math.min(s.maxBudget, s.newCustomerBudget);
  }

  async request(user: AuthUser, input: CreateDeliveryInput): Promise<DeliveryTask> {
    const prior = input.key ? await this.byKey(user.id, input.key) : null;
    if (prior) return prior;
    const [city, s] = await Promise.all([this.cities.getBySlug(input.citySlug), this.dispatch.settings()]);
    // «اطلب أي شيء»: priced by the distance between the two pins when both are set.
    const pricing = cityPricing(city.config);
    const quote = input.pickup.location && input.dropoff.location ? quoteDelivery(pricing, input.pickup.location, input.dropoff.location) : null;
    if (quote && !quote.deliverable) {
      throw new ConflictError(`المسافة ${quote.distanceKm} كم أكبر من نطاق التوصيل (${quote.maxKm} كم)`, 'OUT_OF_RANGE', { distanceKm: quote.distanceKm });
    }
    const buy = input.type === 'buy_for_me';
    if (buy) {
      const max = await this.maxBudget(user.id, s);
      if (input.budget! > max) throw new ConflictError(`أعلى مبلغ للشراء الآن ${money(max)}`, 'BUDGET_LIMIT', { max });
    }
    if (input.scheduledFor) assertAhead(input.scheduledFor);
    const [live] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(deliveryTasks)
      .where(and(eq(deliveryTasks.requesterId, user.id), isNull(deliveryTasks.orderId), inArray(deliveryTasks.status, ['requested', 'assigned', 'picked_up'])));
    if (live!.n >= MAX_LIVE_ERRANDS) throw new ConflictError(`لديك ${live!.n} طلبات جارية؛ انتظر وصول أحدها أو ألغِه`, 'TOO_MANY_ERRANDS');

    const fee = quote?.fee ?? pricing.baseFee;
    const km = quote?.distanceKm ?? null;
    const dispatchAt = input.scheduledFor ? new Date(input.scheduledFor.getTime() - (travelMinutes(km ?? UNKNOWN_TRIP_KM, 'moto') + DISPATCH_LEAD_MINUTES) * 60_000) : new Date();
    try {
      const id = await this.db.transaction(async (tx) => {
        const [task] = await tx
          .insert(deliveryTasks)
          .values({
            cityId: city.id,
            type: input.type,
            number: newReference('E'),
            requesterId: user.id,
            pickup: input.pickup,
            dropoff: input.dropoff,
            itemDescription: input.itemDescription,
            notes: input.notes ?? null,
            scheduledFor: input.scheduledFor ?? null,
            dispatchAt,
            fee,
            commission: courierCommission(fee, s.commissionBps),
            payment: input.payment,
            payer: input.payer ?? (buy ? 'recipient' : 'sender'),
            collect: input.payment === 'cash' ? fee : 0,
            budget: buy ? input.budget! : null,
            key: input.key ?? null,
            code: newCode(),
            trackToken: newToken(),
            distanceKm: km,
          })
          .returning();
        await this.errandMoney.hold(tx, task!, fee + (task!.budget ?? 0), 'request');
        await this.outbox.record(tx, { type: 'delivery.requested', aggregateId: task!.id, payload: { cityId: city.id, requesterId: user.id } });
        return task!.id;
      });
      return taskView(await this.joined(id), 'requester');
    } catch (e) {
      const again = input.key && isUniqueViolation(e) ? await this.byKey(user.id, input.key) : null;
      if (again) return again;
      throw e;
    }
  }

  private async byKey(userId: string, key: string): Promise<DeliveryTask | null> {
    const [row] = await tasksWithCourier(this.db).where(and(eq(deliveryTasks.requesterId, userId), eq(deliveryTasks.key, key)));
    return row ? taskView(row, 'requester') : null;
  }

  /** Creates the delivery of an accepted order. Idempotent (one task per order). */
  async createForOrder(orderId: string): Promise<void> {
    const [row] = await this.db.select({ order: orders, business: businesses }).from(orders).innerJoin(businesses, eq(businesses.id, orders.businessId)).where(eq(orders.id, orderId)).limit(1);
    if (!row || row.order.fulfillment !== 'delivery' || !row.order.address) return;
    const { order, business } = row;
    if (!['accepted', 'preparing', 'ready'].includes(order.status)) return;
    const s = await this.dispatch.settings();
    const at = business.lat !== null && business.lng !== null ? { lat: business.lat, lng: business.lng } : null;
    const km = at && order.address!.location ? roadKm(at, order.address!.location) : null;
    const now = Date.now();
    const readyAt = order.status === 'ready' ? now : order.scheduledFor ? order.scheduledFor.getTime() - travelMinutes(km ?? UNKNOWN_TRIP_KM, 'moto') * 60_000 : now + business.prepMinutes * 60_000;
    await this.db
      .insert(deliveryTasks)
      .values({
        cityId: order.cityId,
        type: 'merchant_to_citizen',
        number: order.number,
        provider: order.deliveryBy,
        orderId: order.id,
        requesterId: order.customerId,
        pickup: { text: business.address ?? business.name, ...(at && { location: at }), ...(business.phone && { contactPhone: business.phone }) },
        dropoff: order.address!,
        itemDescription: `طلب ${order.number} من ${business.name}`,
        notes: order.notes,
        fee: order.deliveryCost,
        commission: order.deliveryBy === 'dari' ? courierCommission(order.deliveryCost, s.commissionBps) : 0,
        payment: order.payment,
        goods: shopGoods(order),
        collect: order.payment === 'cash' ? order.total : 0,
        code: newCode(),
        trackToken: newToken(),
        distanceKm: km,
        scheduledFor: order.scheduledFor,
        readyAt: new Date(readyAt),
        dispatchAt: new Date(Math.max(now, readyAt - DISPATCH_LEAD_MINUTES * 60_000)),
      })
      .onConflictDoNothing({ target: deliveryTasks.orderId });
  }

  // ── Following it ─────────────────────────────────────────────────────────────────────────────

  async listMine(user: AuthUser, cursor: string | undefined, limit: number): Promise<Page<DeliveryTask>> {
    return this.page([eq(deliveryTasks.requesterId, user.id)], cursor, limit, 'requester');
  }

  async assignedToMe(courier: AuthUser, cursor: string | undefined, limit: number): Promise<Page<DeliveryTask>> {
    return this.page([eq(deliveryTasks.courierId, courier.id)], cursor, limit, 'other');
  }

  private async page(conditions: SQL[], cursor: string | undefined, limit: number, viewer: 'requester' | 'other'): Promise<Page<DeliveryTask>> {
    const after = decodeCursor<[string]>(cursor, 1);
    if (after) conditions.push(lt(deliveryTasks.id, after[0]));
    const rows = await tasksWithCourier(this.db).where(and(...conditions)).orderBy(desc(deliveryTasks.id)).limit(limit + 1);
    return toPage(rows, limit, (r) => taskView(r, viewer), (r) => [r.t.id]);
  }

  private async joined(id: string, db: DbExecutor = this.db): Promise<TaskJoined> {
    const [row] = await tasksWithCourier(db).where(eq(deliveryTasks.id, id));
    if (!row) throw new NotFoundError('التوصيلة');
    return row;
  }

  async get(user: AuthUser, id: string): Promise<DeliveryTask> {
    const row = await this.joined(id);
    if (row.t.requesterId === user.id) return taskView(row, 'requester');
    if (row.t.courierId === user.id || hasPlatformPermission(user, 'orders.view')) return taskView(row);
    throw new ForbiddenError();
  }

  /** The delivery behind an order, for its customer or its shop. */
  async ofOrder(user: AuthUser, orderId: string): Promise<DeliveryTask | null> {
    const order = await this.orders.get(user, orderId);
    const [row] = await tasksWithCourier(this.db).where(eq(deliveryTasks.orderId, orderId));
    return row ? taskView(row, order.customerId === user.id ? 'requester' : 'other') : null;
  }

  /** Public page behind the shared link: no phones, no names beyond the first, no street address. */
  async track(token: string): Promise<DeliveryTrack> {
    const [row] = await tasksWithCourier(this.db).where(eq(deliveryTasks.trackToken, token));
    if (!row || (row.t.completedAt && Date.now() - row.t.completedAt.getTime() > TRACK_LINK_HOURS * 3_600_000)) throw new NotFoundError('رابط التتبع');
    const { t, c } = row;
    return {
      number: t.number,
      type: t.type,
      status: t.status,
      provider: t.provider,
      shopName: t.orderId ? ((await this.dispatch.shopOf(t.orderId))?.name ?? null) : null,
      courier: courierCard(row, false),
      pickup: t.pickup.location ?? null,
      dropoff: t.dropoff.location ?? null,
      etaMinutes: etaOf(t, c),
      readyAt: t.readyAt?.toISOString() ?? null,
      pickedUpAt: t.pickedUpAt?.toISOString() ?? null,
      completedAt: t.completedAt?.toISOString() ?? null,
    };
  }

  /** The requester changes their mind. Free until the courier has the goods (or has bought them). */
  async cancel(user: AuthUser, id: string, reason?: string): Promise<DeliveryTask> {
    const courierId = await this.db.transaction(async (tx) => {
      const t = await this.lock(tx, id);
      if (t.requesterId !== user.id || t.orderId) throw new ForbiddenError();
      if (t.status !== 'requested' && t.status !== 'assigned') throw new ConflictError('لا يمكن الإلغاء بعد استلام الغرض', 'INVALID_TRANSITION');
      if (t.receiptAmount !== null && !t.receiptPending) throw new ConflictError('اشترى المندوب الغرض؛ لا يمكن الإلغاء الآن', 'ALREADY_BOUGHT');
      await this.close(tx, t, { status: 'cancelled', cancelReason: reason || 'ألغاها صاحبها' });
      return t.courierId;
    });
    if (courierId) await this.notifications.notify([{ userId: courierId, type: 'delivery.cancelled', title: 'أُلغيت التوصيلة', body: reason || 'ألغاها الزبون. لا تذهب إليها.', data: { taskId: id, href: '/courier' } }]);
    return this.get(user, id);
  }

  /** Ends an errand before its handover and gives back what was held. */
  private async close(tx: Transaction, t: TaskRow, set: Partial<TaskRow>): Promise<void> {
    await tx.update(deliveryTasks).set({ completedAt: new Date(), ...set }).where(eq(deliveryTasks.id, t.id));
    await this.orderDelivery.withdrawOffers(tx, t.id);
    await this.errandMoney.refund(tx, t);
  }

  /** «اشترِ لي» above the agreed budget: the customer says yes (and the difference is held) or no. */
  async answerReceipt(user: AuthUser, id: string, approve: boolean): Promise<DeliveryTask> {
    const t = await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.requesterId !== user.id) throw new ForbiddenError();
      if (!row.receiptPending || row.receiptAmount === null) throw new ConflictError('لا توجد فاتورة بانتظار موافقتك', 'INVALID_TRANSITION');
      if (approve) {
        await this.errandMoney.hold(tx, row, row.receiptAmount - (row.budget ?? 0), String(row.receiptAmount));
        await tx.update(deliveryTasks).set({ budget: row.receiptAmount, receiptPending: false }).where(eq(deliveryTasks.id, id));
      } else {
        await tx.update(deliveryTasks).set({ receiptAmount: null, receiptUrl: null, receiptPending: false, ...(row.payment === 'cash' && { collect: row.fee }) }).where(eq(deliveryTasks.id, id));
      }
      return row;
    });
    await this.notifications.notify([
      {
        userId: t.courierId!,
        type: 'delivery.update',
        title: approve ? 'وافق الزبون على المبلغ' : 'لم يوافق الزبون على المبلغ',
        body: approve ? `اشترِ بقيمة ${money(t.receiptAmount!)}` : `الحد المتفق عليه ${money(t.budget ?? 0)}. راسله أو اعتذر عن الطلب.`,
        data: { taskId: id, href: '/courier' },
      },
    ]);
    return this.get(user, id);
  }

  async rate(user: AuthUser, id: string, input: DeliveryRateInput): Promise<DeliveryTask> {
    await this.db.transaction(async (tx) => {
      const t = await this.lock(tx, id);
      if (t.requesterId !== user.id) throw new ForbiddenError();
      if (t.status !== 'delivered' || !t.courierId) throw new ConflictError('التقييم بعد وصول التوصيلة', 'INVALID_TRANSITION');
      if (t.rating !== null) throw new ConflictError('قيّمت هذه التوصيلة سابقاً', 'ALREADY_RATED');
      await tx.update(deliveryTasks).set({ rating: input.stars, ratingComment: input.comment ?? null }).where(eq(deliveryTasks.id, id));
      await tx.update(couriers).set({ ratingSum: sql`${couriers.ratingSum} + ${input.stars}`, ratingCount: sql`${couriers.ratingCount} + 1` }).where(eq(couriers.userId, t.courierId));
    });
    return this.get(user, id);
  }

  // ── The conversation ─────────────────────────────────────────────────────────────────────────

  private async talkers(user: AuthUser, id: string): Promise<TaskRow> {
    const { t } = await this.joined(id);
    if (t.requesterId !== user.id && t.courierId !== user.id) throw new ForbiddenError();
    return t;
  }

  async messages(user: AuthUser, id: string): Promise<DeliveryMessage[]> {
    await this.talkers(user, id);
    const rows = await this.db
      .select({ m: deliveryMessages, name: users.name })
      .from(deliveryMessages)
      .innerJoin(users, eq(users.id, deliveryMessages.senderId))
      .where(eq(deliveryMessages.taskId, id))
      .orderBy(desc(deliveryMessages.id))
      .limit(100);
    return rows.reverse().map(({ m, name }) => ({ id: m.id, mine: m.senderId === user.id, sender: maskName(name), body: m.body, photoUrl: m.photoUrl, createdAt: m.createdAt.toISOString() }));
  }

  async say(user: AuthUser, id: string, input: DeliveryMessageInput): Promise<DeliveryMessage[]> {
    const t = await this.talkers(user, id);
    const other = t.requesterId === user.id ? t.courierId : t.requesterId;
    if (!other || !isLiveDelivery(t.status)) throw new ConflictError('المحادثة متاحة أثناء التوصيل فقط', 'INVALID_TRANSITION');
    await this.db.insert(deliveryMessages).values({ taskId: id, senderId: user.id, body: input.body, photoUrl: input.photoUrl ?? null });
    await this.notifications.nudge([
      {
        userId: other,
        type: 'delivery.message',
        title: other === t.courierId ? `رسالة من الزبون · ${t.number}` : `رسالة من المندوب · ${t.number}`,
        body: input.body || 'أرسل صورة',
        data: { taskId: id, href: other === t.courierId ? '/courier' : `/deliveries/${id}` },
      },
    ]);
    return this.messages(user, id);
  }

  // ── The courier's hands ──────────────────────────────────────────────────────────────────────

  /** What a courier carries right now, with everything needed to deliver it. */
  async tasksOf(courierId: string): Promise<CourierTask[]> {
    const rows = await tasksWithCourier(this.db)
      .where(and(eq(deliveryTasks.courierId, courierId), inArray(deliveryTasks.status, ['assigned', 'picked_up'])))
      .orderBy(deliveryTasks.assignedAt);
    const parties = await this.parties(rows.map((r) => r.t));
    return rows.map((r) => courierTaskView(r, parties.get(r.t.id)!));
  }

  private async parties(tasks: TaskRow[]): Promise<Map<string, TaskParties>> {
    if (!tasks.length) return new Map();
    const orderIds = tasks.flatMap((t) => (t.orderId ? [t.orderId] : []));
    const [people, shops, items] = await Promise.all([
      this.db.select({ id: users.id, name: users.name, phone: users.phone, verifiedAt: users.phoneVerifiedAt }).from(users).where(inArray(users.id, [...new Set(tasks.map((t) => t.requesterId))])),
      orderIds.length ? this.db.select({ orderId: orders.id, name: businesses.name, phone: businesses.phone }).from(orders).innerJoin(businesses, eq(businesses.id, orders.businessId)).where(inArray(orders.id, orderIds)) : [],
      orderIds.length ? this.db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)) : [],
    ]);
    const person = new Map(people.map((p) => [p.id, p]));
    const shop = new Map(shops.map((x) => [x.orderId, x]));
    return new Map(
      tasks.map((t) => {
        const p = person.get(t.requesterId)!;
        const sh = t.orderId ? shop.get(t.orderId) : undefined;
        return [
          t.id,
          {
            shop: sh ? { name: sh.name, phone: sh.phone } : null,
            customer: { name: p.name, phone: t.dropoff.contactPhone ?? p.phone, verified: p.verifiedAt !== null },
            items: items.filter((i) => i.orderId === t.orderId).map((i) => ({ name: i.name, quantity: i.quantity, details: [...i.options.map((o) => o.choice), i.note].filter(Boolean).join('، ') || null })),
          },
        ];
      }),
    );
  }

  private async taskOf(courierId: string, id: string): Promise<CourierTask> {
    const row = await this.joined(id);
    if (row.t.courierId !== courierId) throw new NotFoundError('التوصيلة');
    return courierTaskView(row, (await this.parties([row.t])).get(id)!);
  }

  /** Locks a task the one safe way: its order first, then the task. */
  private async lock(tx: DbExecutor, id: string): Promise<TaskRow> {
    const [peek] = await tx.select({ orderId: deliveryTasks.orderId }).from(deliveryTasks).where(eq(deliveryTasks.id, id));
    if (!peek) throw new NotFoundError('التوصيلة');
    if (peek.orderId) await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, peek.orderId)).for('update');
    const [t] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.id, id)).for('update');
    return t!;
  }

  private async mine(tx: DbExecutor, courierId: string, id: string): Promise<TaskRow> {
    const t = await this.lock(tx, id);
    if (t.courierId !== courierId) throw new NotFoundError('التوصيلة');
    return t;
  }

  /** «اشترِ لي»: what the goods cost, with a photo of the bill. Above the budget waits for the customer. */
  async receipt(courier: AuthUser, id: string, input: DeliveryReceiptInput): Promise<CourierTask> {
    const { t, pending } = await this.db.transaction(async (tx) => {
      const row = await this.mine(tx, courier.id, id);
      if (row.type !== 'buy_for_me' || row.status !== 'assigned') throw new ConflictError('الفاتورة تُسجَّل قبل استلام الغرض', 'INVALID_TRANSITION');
      const over = input.amount > (row.budget ?? 0);
      await tx
        .update(deliveryTasks)
        .set({ receiptAmount: input.amount, receiptUrl: input.url ?? null, receiptPending: over, ...(row.payment === 'cash' && { collect: row.fee + input.amount }) })
        .where(eq(deliveryTasks.id, id));
      return { t: row, pending: over };
    });
    await this.notifications.notify([
      {
        userId: t.requesterId,
        type: 'delivery.update',
        title: pending ? 'المبلغ أعلى مما اتفقنا عليه' : 'اشترى المندوب طلبك',
        body: pending ? `الفاتورة ${money(input.amount)} وحدّك ${money(t.budget ?? 0)}. وافق أو ارفض من صفحة التوصيلة.` : `الفاتورة ${money(input.amount)} · أجرة التوصيل ${money(t.fee)}`,
        data: { taskId: id, href: `/deliveries/${id}` },
      },
    ]);
    return this.taskOf(courier.id, id);
  }

  /** The courier's progress, one tap at a time. Handover proves itself by cash, the code, or a photo. */
  async step(courier: AuthUser, id: string, input: CourierStepInput): Promise<CourierTask> {
    const now = new Date();
    const wrong = (m = 'خطوة غير متاحة الآن') => new ConflictError(m, 'INVALID_TRANSITION');
    const t = await this.db.transaction(async (tx) => {
      const row = await this.mine(tx, courier.id, id);
      const set = (v: Partial<TaskRow>) => tx.update(deliveryTasks).set(v).where(eq(deliveryTasks.id, id));
      switch (input.step) {
        case 'arrived_pickup':
          if (row.status !== 'assigned') throw wrong();
          await set({ arrivedPickupAt: row.arrivedPickupAt ?? now });
          break;
        case 'picked_up':
          if (row.status !== 'assigned') throw wrong();
          if (row.type === 'buy_for_me' && row.receiptAmount === null) throw wrong('سجّل مبلغ الفاتورة أولاً');
          if (row.receiptPending) throw wrong('انتظر موافقة الزبون على المبلغ');
          await set({ status: 'picked_up', pickedUpAt: now, arrivedPickupAt: row.arrivedPickupAt ?? now });
          if (row.orderId) await this.orders.transition(tx, row.orderId, 'out_for_delivery', 'courier', courier.id);
          break;
        case 'arrived_dropoff':
          if (row.status !== 'picked_up') throw wrong();
          await set({ arrivedDropoffAt: row.arrivedDropoffAt ?? now });
          break;
        case 'delivered':
          if (row.status !== 'picked_up') throw wrong();
          await this.handOver(tx, row, { handover: this.proof(row, input), proofUrl: input.proofUrl ?? null }, courier.id, 'courier');
          break;
        case 'failed':
          await this.fail(tx, row, input);
          break;
      }
      return row;
    });
    await this.tellStep(t, input);
    return this.taskOf(courier.id, id);
  }

  private proof(t: TaskRow, input: CourierStepInput): string {
    if (!needsDeliveryCode(t)) return 'cash';
    if (input.code) {
      if (input.code !== t.code) throw new ValidationError('الرمز غير صحيح؛ اطلبه من المستلم');
      return 'code';
    }
    if (input.proofUrl) return 'photo';
    throw new ConflictError('أدخل رمز المستلم أو التقط صورة التسليم', 'CODE_REQUIRED');
  }

  /** Delivered: the order completes (which pays everyone), or the errand is settled. */
  private async handOver(tx: Transaction, t: TaskRow, how: { handover: string; proofUrl: string | null }, actorId: string, actor: 'courier' | 'merchant'): Promise<void> {
    await tx.update(deliveryTasks).set({ status: 'delivered', completedAt: new Date(), ...how }).where(eq(deliveryTasks.id, t.id));
    if (t.orderId) await this.orders.transition(tx, t.orderId, 'delivered', actor, actorId);
    else {
      await this.errandMoney.settle(tx, t);
      await this.referrals.qualify(tx, t.requesterId);
    }
    if (t.courierId) await tx.update(couriers).set({ trips: sql`${couriers.trips} + 1` }).where(eq(couriers.userId, t.courierId));
  }

  /** It did not work out. Before the goods are in hand an errand just ends; after that, staff decide. */
  private async fail(tx: Transaction, t: TaskRow, input: CourierStepInput): Promise<void> {
    if (!input.reason) throw new ValidationError('اختر السبب');
    if (t.status === 'assigned' && !t.orderId) return this.close(tx, t, { status: 'failed', failReason: input.reason });
    if (t.status !== 'picked_up') throw new ConflictError('خطوة غير متاحة الآن', 'INVALID_TRANSITION');
    if (input.reason === 'no_answer') {
      const waited = t.arrivedDropoffAt ? minutesAgo(t.arrivedDropoffAt) : 0;
      if (waited < NO_ANSWER_WAIT_MINUTES) throw new ConflictError(`اضغط «وصلت» واتصل بالزبون وانتظر ${NO_ANSWER_WAIT_MINUTES} دقائق قبل هذا`, 'TOO_EARLY');
    }
    await tx.update(deliveryTasks).set({ status: 'failed', completedAt: new Date(), failReason: input.reason, proofUrl: input.proofUrl ?? null }).where(eq(deliveryTasks.id, t.id));
  }

  private async tellStep(t: TaskRow, input: CourierStepInput): Promise<void> {
    const href = `/deliveries/${t.id}`;
    const data = { taskId: t.id, orderId: t.orderId, href };
    const say = (title: string, body: string): NewNotification => ({ userId: t.requesterId, type: 'delivery.update', title, body, data });
    const giveCode = needsDeliveryCode(t) ? `أعطِ المندوب الرمز ${t.code}` : t.collect ? `جهّز ${money(t.collect)} نقداً` : 'المندوب عند الباب';
    const items: NewNotification[] = [];
    if (input.step === 'arrived_pickup' && t.orderId) items.push(...(await this.shopStaff(t.orderId)).map((userId) => ({ userId, type: 'delivery.courier_here', title: `المندوب وصل لاستلام ${t.number}`, body: 'سلّمه الطلب عندما يجهز', data: { orderId: t.orderId } })));
    // An order tells its customer itself when it leaves and arrives.
    if (input.step === 'picked_up' && !t.orderId) items.push(say('المندوب في الطريق إليك', t.number));
    if (input.step === 'arrived_dropoff') items.push(say('وصل المندوب', giveCode));
    if (input.step === 'delivered' && (!t.orderId || (needsDeliveryCode(t) && !input.code))) items.push(say('تم التسليم', input.code || !needsDeliveryCode(t) ? 'قيّم المندوب من صفحة التوصيلة' : 'سُلّمت بصورة بدل الرمز. إن لم تصلك فأبلغنا فوراً من صفحة التوصيلة.'));
    if (input.step === 'failed') items.push(say('تعذّر التوصيل', `${DELIVERY_FAIL_LABEL[input.reason!]}. ${t.status === 'picked_up' ? 'سيتواصل معك فريق داري.' : 'لم يُؤخذ منك أي مبلغ.'}`));
    if (items.length) await this.notifications.notify(items);
    await this.notifications.ping([t.requesterId], 'delivery.update');
    if (input.step === 'failed' && t.status === 'picked_up') await this.dispatch.alertFailed(t, DELIVERY_FAIL_LABEL[input.reason!]);
  }

  private async shopStaff(orderId: string): Promise<string[]> {
    const rows = await this.db
      .select({ userId: businessMembers.userId })
      .from(orders)
      .innerJoin(businessMembers, and(eq(businessMembers.businessId, orders.businessId), inArray(businessMembers.role, ['owner', 'manager', 'cashier'])))
      .where(eq(orders.id, orderId));
    return rows.map((r) => r.userId);
  }

  /** The courier cannot make it: someone else is found, and he is not asked again for this one. */
  async drop(courier: AuthUser, id: string, reason?: string): Promise<void> {
    const t = await this.db.transaction(async (tx) => {
      const row = await this.mine(tx, courier.id, id);
      if (row.status !== 'assigned') throw new ConflictError('استلمت الغرض؛ لا يمكن الاعتذار الآن', 'INVALID_TRANSITION');
      if (row.receiptAmount !== null) throw new ConflictError('سجّلت فاتورة الشراء؛ تواصل مع الدعم', 'ALREADY_BOUGHT');
      await this.reopen(tx, row);
      await tx.update(deliveryOffers).set({ status: 'withdrawn' }).where(and(eq(deliveryOffers.taskId, id), eq(deliveryOffers.courierId, courier.id), eq(deliveryOffers.status, 'accepted')));
      await this.audit.record(tx, { actorId: courier.id, action: 'delivery.dropped', entityType: 'delivery', entityId: id, changes: { reason: reason ?? null } });
      return row;
    });
    await this.notifications.notify([{ userId: t.requesterId, type: 'delivery.update', title: 'نبحث لك عن مندوب آخر', body: 'اعتذر المندوب؛ توصيلتك ما زالت قائمة.', data: { taskId: id, orderId: t.orderId, href: `/deliveries/${id}` } }]);
    await this.dispatch.wake();
  }

  /** Back to the automatic search, from now. */
  private async reopen(tx: DbExecutor, t: TaskRow): Promise<void> {
    await tx
      .update(deliveryTasks)
      .set({ status: 'requested', provider: 'dari', courierId: null, cashMode: null, assignedAt: null, arrivedPickupAt: null, courierLat: null, courierLng: null, courierSeenAt: null, dispatchAt: new Date(), openedAt: null, alertedAt: null })
      .where(eq(deliveryTasks.id, t.id));
  }

  // ── The shop ─────────────────────────────────────────────────────────────────────────────────

  /** Who brings this order: a Dari courier, or the shop (and which member of its team). */
  async setBearer(user: AuthUser, businessId: string, orderId: string, input: OrderDeliveryInput): Promise<DeliveryTask> {
    await this.access.require(user, businessId, 'orders.dispatch');
    const s = await this.dispatch.settings();
    const { id, told } = await this.db.transaction(async (tx) => {
      const [o] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.businessId, businessId))).for('update');
      if (!o) throw new NotFoundError('الطلب');
      const [t] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.orderId, orderId)).for('update');
      if (!t) throw new ConflictError('اقبل الطلب أولاً', 'INVALID_TRANSITION');
      if (t.status !== 'requested' && t.status !== 'assigned') throw new ConflictError('خرج الطلب للتوصيل ولا يمكن تغيير المندوب', 'INVALID_TRANSITION');
      if (input.provider === 'dari') {
        if (t.provider === 'dari') return { id: t.id, told: null };
        await this.reopen(tx, t);
        await tx.update(deliveryTasks).set({ commission: courierCommission(t.fee, s.commissionBps) }).where(eq(deliveryTasks.id, t.id));
        await tx.update(orders).set({ deliveryBy: 'dari' }).where(eq(orders.id, orderId));
        return { id: t.id, told: t.courierId };
      }
      if (t.provider === 'dari' && t.courierId) throw new ConflictError('قبل مندوب داري هذا الطلب وهو في الطريق إليك', 'COURIER_ON_WAY');
      if (input.courierId) {
        const role = await this.access.roleOf(input.courierId, businessId);
        if (!role) throw new ValidationError('هذا الشخص ليس من فريق المحل');
      }
      await this.orderDelivery.byShop(tx, orderId, t.id, { courierId: input.courierId ?? null, status: input.courierId ? 'assigned' : 'requested', assignedAt: input.courierId ? new Date() : null });
      return { id: t.id, told: input.courierId ?? null };
    });
    if (told && told !== user.id) {
      const mine = input.provider === 'shop';
      await this.notifications.notify([{ userId: told, type: mine ? 'delivery.assigned' : 'delivery.unassigned', title: mine ? 'أُسندت إليك توصيلة' : 'سُحبت منك توصيلة', body: mine ? 'افتح صفحة المندوب لترى العنوان وتبدأ.' : 'سيوصلها مندوب داري.', data: { taskId: id, href: '/courier' } }]);
    }
    if (input.provider === 'dari') await this.dispatch.wake();
    return taskView(await this.joined(id));
  }

  // ── The operations desk ──────────────────────────────────────────────────────────────────────

  async adminList(q: AdminDeliveriesQuery): Promise<Page<AdminDelivery>> {
    await this.dispatch.wake();
    const conditions: SQL[] = [];
    if (q.filter === 'live') conditions.push(inArray(deliveryTasks.status, ['requested', 'assigned', 'picked_up']));
    if (q.filter === 'unassigned') conditions.push(eq(deliveryTasks.status, 'requested'));
    if (q.filter === 'failed') conditions.push(eq(deliveryTasks.status, 'failed'));
    if (q.filter === 'done') conditions.push(eq(deliveryTasks.status, 'delivered'));
    const after = decodeCursor<[string]>(q.cursor, 1);
    if (after) conditions.push(lt(deliveryTasks.id, after[0]));
    const rows = await tasksWithCourier(this.db)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(deliveryTasks.id))
      .limit(q.limit + 1);
    const page = toPage(rows, q.limit, (r) => r, (r) => [r.t.id]);
    return { items: await this.adminViews(page.items), nextCursor: page.nextCursor };
  }

  private async adminViews(rows: TaskJoined[]): Promise<AdminDelivery[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.t.id);
    const orderIds = rows.flatMap((r) => (r.t.orderId ? [r.t.orderId] : []));
    const [people, shops, asked] = await Promise.all([
      this.db.select({ id: users.id, name: users.name, phone: users.phone }).from(users).where(inArray(users.id, [...new Set(rows.map((r) => r.t.requesterId))])),
      orderIds.length ? this.db.select({ orderId: orders.id, id: businesses.id, name: businesses.name, phone: businesses.phone }).from(orders).innerJoin(businesses, eq(businesses.id, orders.businessId)).where(inArray(orders.id, orderIds)) : [],
      this.db.select({ taskId: deliveryOffers.taskId, n: sql<number>`count(distinct ${deliveryOffers.courierId})::int` }).from(deliveryOffers).where(inArray(deliveryOffers.taskId, ids)).groupBy(deliveryOffers.taskId),
    ]);
    const person = new Map(people.map((p) => [p.id, p]));
    const shop = new Map(shops.map((x) => [x.orderId, { id: x.id, name: x.name, phone: x.phone }]));
    const count = new Map(asked.map((a) => [a.taskId, a.n]));
    return rows.map((r) => ({
      ...taskView(r),
      shop: r.t.orderId ? (shop.get(r.t.orderId) ?? null) : null,
      customer: person.get(r.t.requesterId)!,
      commission: r.t.commission,
      asked: count.get(r.t.id) ?? 0,
      minutes: minutesAgo(r.t.createdAt),
    }));
  }

  private async adminView(id: string): Promise<AdminDelivery> {
    return (await this.adminViews([await this.joined(id)]))[0]!;
  }

  /** Staff choose the courier, or send it back to the automatic search. */
  async assign(staff: AuthUser, id: string, courierId: string | null): Promise<AdminDelivery> {
    const { before, after } = await this.db.transaction(async (tx) => {
      const t = await this.lock(tx, id);
      if (t.status !== 'requested' && t.status !== 'assigned') throw new ConflictError('استلم المندوب الطلب ولا يمكن تغييره الآن', 'INVALID_TRANSITION');
      if (courierId && courierId === t.courierId) return { before: t, after: t };
      await this.orderDelivery.withdrawOffers(tx, id);
      if (t.courierId) await tx.update(deliveryOffers).set({ status: 'withdrawn' }).where(and(eq(deliveryOffers.taskId, id), eq(deliveryOffers.courierId, t.courierId), eq(deliveryOffers.status, 'accepted')));
      await this.reopen(tx, t);
      const taken = courierId ? await this.dispatch.take(tx, t, courierId, true) : null;
      if (t.orderId) await tx.update(orders).set({ deliveryBy: 'dari' }).where(eq(orders.id, t.orderId));
      await this.audit.record(tx, { actorId: staff.id, action: 'order.reassigned', entityType: t.orderId ? 'order' : 'delivery', entityId: t.orderId ?? id, changes: { from: t.courierId, to: courierId } });
      return { before: t, after: taken };
    });
    const items: NewNotification[] = [];
    if (before.courierId && before.courierId !== courierId) items.push({ userId: before.courierId, type: 'delivery.unassigned', title: 'سُحبت منك توصيلة', body: 'أعاد فريق داري إسنادها.', data: { taskId: id, href: '/courier' } });
    if (courierId && before.courierId !== courierId) items.push({ userId: courierId, type: 'delivery.assigned', title: 'أُسندت إليك توصيلة', body: `${before.itemDescription ?? before.number}`, data: { taskId: id, href: '/courier' } });
    await this.notifications.notify(items);
    if (after && before.courierId !== courierId) await this.dispatch.tellAssigned(after);
    if (!courierId) await this.dispatch.wake();
    return this.adminView(id);
  }

  async cancelByStaff(staff: AuthUser, id: string, reason: string): Promise<AdminDelivery> {
    const t = await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.orderId) throw new ConflictError('ألغِ الطلب نفسه من صفحته', 'HAS_ORDER');
      if (!isLiveDelivery(row.status)) throw new ConflictError('انتهت هذه التوصيلة', 'INVALID_TRANSITION');
      await this.close(tx, row, { status: 'cancelled', cancelReason: reason });
      await this.audit.record(tx, { actorId: staff.id, action: 'delivery.cancelled', entityType: 'delivery', entityId: id, changes: { reason } });
      return row;
    });
    await this.notifications.notify([t.requesterId, t.courierId].filter((x): x is string => !!x).map((userId) => ({ userId, type: 'delivery.cancelled', title: 'أُلغيت التوصيلة', body: `ألغاها فريق داري: ${reason}`, data: { taskId: id } })));
    return this.adminView(id);
  }

  /** After a failed handover: another try, or the goods went back and the customer's money with them. */
  async resolve(staff: AuthUser, id: string, input: DeliveryResolveInput): Promise<AdminDelivery> {
    const t = await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.status !== 'failed' || !row.pickedUpAt) throw new ConflictError('هذه التوصيلة ليست متعذّرة', 'INVALID_TRANSITION');
      if (input.outcome === 'retry') {
        await tx.update(deliveryTasks).set({ status: 'picked_up', completedAt: null, failReason: null, arrivedDropoffAt: null }).where(eq(deliveryTasks.id, id));
      } else {
        if (row.orderId) await this.orders.transition(tx, row.orderId, 'cancelled', 'system', staff.id, `تعذّر التوصيل: ${DELIVERY_FAIL_LABEL[row.failReason as keyof typeof DELIVERY_FAIL_LABEL] ?? ''}`);
        else await this.close(tx, row, { status: 'cancelled', cancelReason: 'عاد الغرض إلى صاحبه' });
        if (input.payCourier) await this.errandMoney.payTrip(tx, row, staff.id);
      }
      await this.audit.record(tx, { actorId: staff.id, action: 'delivery.resolved', entityType: 'delivery', entityId: id, changes: input });
      return row;
    });
    if (t.courierId) {
      await this.notifications.notify([
        {
          userId: t.courierId,
          type: 'delivery.update',
          title: input.outcome === 'retry' ? `أعد المحاولة: ${t.number}` : `أُغلقت التوصيلة ${t.number}`,
          body: input.outcome === 'retry' ? 'تواصلنا مع الزبون؛ عد إليه الآن.' : input.payCourier ? 'أعد الغرض إلى مصدره. أُضيفت أجرة المشوار لمحفظتك.' : 'أعد الغرض إلى مصدره.',
          data: { taskId: id, href: '/courier' },
        },
      ]);
    }
    return this.adminView(id);
  }

  /** Staff confirm a handover the courier could not (a dead phone, a lost code). */
  async deliverByStaff(staff: AuthUser, id: string): Promise<AdminDelivery> {
    await this.db.transaction(async (tx) => {
      const t = await this.lock(tx, id);
      if (t.status !== 'picked_up') throw new ConflictError('خطوة غير متاحة الآن', 'INVALID_TRANSITION');
      await this.handOver(tx, t, { handover: 'staff', proofUrl: null }, staff.id, 'courier');
      await this.audit.record(tx, { actorId: staff.id, action: 'delivery.confirmed', entityType: 'delivery', entityId: id, changes: {} });
    });
    return this.adminView(id);
  }

  /**
   * Orders a shop never answered: cancelled, the money returned, and the customer told. A scheduled
   * order waits for its shop until an hour before its time.
   */
  async cancelUnanswered(): Promise<number> {
    const s = await this.dispatch.settings();
    const late = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          eq(orders.status, 'pending'),
          lt(orders.createdAt, sql`now() - make_interval(mins => ${s.unansweredMinutes})`),
          or(isNull(orders.scheduledFor), lt(orders.scheduledFor, sql`now() + interval '1 hour'`)),
        ),
      )
      .limit(50);
    let n = 0;
    for (const { id } of late) {
      await this.db.transaction(async (tx) => {
        const [o] = await tx.select({ status: orders.status }).from(orders).where(eq(orders.id, id)).for('update');
        if (o?.status !== 'pending') return;
        await this.orders.transition(tx, id, 'cancelled', 'system', null, 'لم يردّ المحل على الطلب');
        n++;
      });
    }
    return n;
  }
}
