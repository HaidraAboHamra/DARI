import { money } from '@dari/contracts/i18n';
import { Inject, Injectable } from '@nestjs/common';
import {
  type AdminOrderDetail,
  type AdminOrderRow,
  type AdminOrdersQuery,
  type AdminReassignInput,
  type CompensateInput,
  hasPlatformPermission,
  OPS_THRESHOLDS,
  type Page,
  type StaffNote,
  type StaffNoteInput,
} from '@dari/contracts';
import { and, desc, eq, ilike, inArray, isNull, lt, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, DB_READ, type Database } from '../../infrastructure/database/database.module';
import { businesses, deliveryTasks, orderItems, orders, orderStatusHistory, staffNotes, users, walletAccounts, walletEntries, walletTxs } from '../../infrastructure/database/schema';
import { NotificationsService } from '../notifications/notifications.service';
import { OrdersService } from '../orders/orders.service';
import { AuditService } from '../platform/audit.service';
import { LedgerService } from '../wallet/ledger.service';
import { notesOn } from './notes';
import { ACTIVE_ORDER, CANCELLABLE, CANCELLED, COMPLETED, IN_PROGRESS } from './order-groups';
import { within } from './range';

const minutesSince = (d: Date) => Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));

/** The operations desk's view of every order: find, inspect, cancel, re-dispatch and compensate. */
@Injectable()
export class AdminOrdersService {
  constructor(
    @Inject(DB_READ) private readonly read: Database,
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private base() {
    const customer = alias(users, 'customer');
    const courier = alias(users, 'courier');
    const query = this.read
      .select({
        o: orders,
        businessName: businesses.name,
        businessPhone: businesses.phone,
        customerName: customer.name,
        customerPhone: customer.phone,
        courierName: courier.name,
        courierPhone: courier.phone,
      })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .innerJoin(customer, eq(customer.id, orders.customerId))
      .leftJoin(deliveryTasks, eq(deliveryTasks.orderId, orders.id))
      .leftJoin(courier, eq(courier.id, deliveryTasks.courierId));
    return { query, customer };
  }

  async list(q: AdminOrdersQuery): Promise<Page<AdminOrderRow>> {
    const { query, customer } = this.base();
    const where: SQL[] = [];
    const late = sql`${orders.createdAt} < now() - make_interval(mins => ${OPS_THRESHOLDS.delayedMinutes})`;
    switch (q.filter) {
      case 'active':
        where.push(inArray(orders.status, [...ACTIVE_ORDER]));
        break;
      case 'pending':
        where.push(eq(orders.status, 'pending'));
        break;
      case 'in_progress':
        where.push(inArray(orders.status, [...IN_PROGRESS]));
        break;
      case 'completed':
        where.push(inArray(orders.status, [...COMPLETED]));
        break;
      case 'cancelled':
        where.push(inArray(orders.status, [...CANCELLED]));
        break;
      case 'delayed':
        where.push(inArray(orders.status, [...ACTIVE_ORDER]), late);
        break;
    }
    if (q.businessId) where.push(eq(orders.businessId, q.businessId));
    if (q.customerId) where.push(eq(orders.customerId, q.customerId));
    if (q.payment) where.push(eq(orders.payment, q.payment));
    if (q.from || q.to) where.push(within(orders.createdAt, { from: q.from ?? '2000-01-01', to: q.to ?? '2999-12-31' }));
    if (q.q) {
      const term = q.q.replace(/[%_]/g, '');
      const digits = term.replace(/\D/g, '').replace(/^0+/, '');
      const parts = [ilike(orders.number, `%${term}%`), ilike(businesses.name, `%${term}%`), ilike(customer.name, `%${term}%`)];
      if (digits.length >= 4) parts.push(ilike(customer.phone, `%${digits}%`));
      where.push(or(...parts)!);
    }
    const after = decodeCursor<[string]>(q.cursor, 1);
    if (after) where.push(lt(orders.id, after[0]));
    const rows = await query
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(orders.id))
      .limit(q.limit + 1);
    return toPage(rows, q.limit, (r) => this.row(r), (r) => [r.o.id]);
  }

  private row(r: {
    o: typeof orders.$inferSelect;
    businessName: string;
    customerName: string | null;
    customerPhone: string;
    courierName: string | null;
    courierPhone: string | null;
  }): AdminOrderRow {
    const minutes = minutesSince(r.o.createdAt);
    const active = (ACTIVE_ORDER as readonly string[]).includes(r.o.status);
    return {
      id: r.o.id,
      number: r.o.number,
      status: r.o.status,
      fulfillment: r.o.fulfillment,
      payment: r.o.payment,
      total: r.o.total,
      commission: r.o.commission,
      business: { id: r.o.businessId, name: r.businessName },
      customer: { id: r.o.customerId, name: r.customerName, phone: r.customerPhone },
      courier: r.courierPhone ? (r.courierName ?? r.courierPhone) : null,
      createdAt: r.o.createdAt.toISOString(),
      minutes,
      delayed: active && minutes >= OPS_THRESHOLDS.delayedMinutes,
    };
  }

  async detail(user: AuthUser, id: string): Promise<AdminOrderDetail> {
    const { query } = this.base();
    const [r] = await query.where(eq(orders.id, id)).limit(1);
    if (!r) throw new NotFoundError('الطلب');
    const actor = alias(users, 'actor');
    const courier = alias(users, 'courier');
    const [items, history, task, money, staff] = await Promise.all([
      this.read.select().from(orderItems).where(eq(orderItems.orderId, id)),
      this.read
        .select({ h: orderStatusHistory, name: actor.name, phone: actor.phone })
        .from(orderStatusHistory)
        .leftJoin(actor, eq(actor.id, orderStatusHistory.actorId))
        .where(eq(orderStatusHistory.orderId, id))
        .orderBy(orderStatusHistory.id),
      this.read
        .select({ t: deliveryTasks, name: courier.name, phone: courier.phone })
        .from(deliveryTasks)
        .leftJoin(courier, eq(courier.id, deliveryTasks.courierId))
        .where(eq(deliveryTasks.orderId, id))
        .limit(1),
      this.read
        .select({ at: walletEntries.createdAt, kind: walletTxs.kind, memo: sql<string | null>`coalesce(${walletEntries.memo}, ${walletTxs.memo})`, amount: walletEntries.amount, ownerType: walletAccounts.ownerType, systemCode: walletAccounts.systemCode })
        .from(walletEntries)
        .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
        .innerJoin(walletAccounts, eq(walletAccounts.id, walletEntries.accountId))
        .where(eq(walletTxs.ref, `order:${id}`))
        .orderBy(walletEntries.id),
      notesOn(this.read, 'order', id),
    ]);
    const base = this.row(r);
    const o = r.o;
    const done = (COMPLETED as readonly string[]).includes(o.status);
    const manage = hasPlatformPermission(user, 'orders.manage');
    const t = task[0];
    const account = (m: { ownerType: string; systemCode: string | null }) =>
      m.ownerType === 'system' ? ({ revenue: 'إيراد داري', escrow: 'أمانات', cash_in: 'صندوق', adjustments: 'تسويات', marketing: 'تسويق' }[m.systemCode ?? ''] ?? m.systemCode ?? '') : m.ownerType === 'business' ? 'محفظة المتجر' : 'محفظة العميل';
    return {
      ...base,
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      discount: o.discount,
      currency: o.currency,
      merchantNet: done ? o.total - o.commission : 0,
      address: o.address ? { text: o.address.text, lat: o.address.location?.lat, lng: o.address.location?.lng } : null,
      notes: o.notes,
      businessPhone: r.businessPhone,
      items: items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        total: i.unitPrice * i.quantity,
        details: [...i.options.map((x) => x.choice), i.note].filter(Boolean).join('، ') || null,
      })),
      delivery: t
        ? {
            id: t.t.id,
            status: t.t.status,
            fee: t.t.fee,
            courier: t.t.courierId && t.phone ? { id: t.t.courierId, name: t.name, phone: t.phone } : null,
            assignedAt: t.t.assignedAt?.toISOString() ?? null,
            completedAt: t.t.completedAt?.toISOString() ?? null,
          }
        : null,
      history: history.map(({ h, name, phone }) => ({ from: h.fromStatus, to: h.toStatus, by: phone ? (name ?? phone) : null, reason: h.reason, at: h.createdAt.toISOString() })),
      money: money.map((m) => ({ at: m.at.toISOString(), kind: m.kind, memo: m.memo, amount: Number(m.amount), account: account(m) })),
      staffNotes: staff,
      can: {
        cancel: manage && CANCELLABLE.includes(o.status),
        reassign: manage && !!t && ['requested', 'assigned'].includes(t.t.status),
        compensate: manage && hasPlatformPermission(user, 'wallet.manage'),
      },
    };
  }

  /** Staff cancel: goes through the order state machine, so stock, coupons and wallet money are returned. */
  async cancel(staff: AuthUser, id: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [o] = await tx.select({ status: orders.status, number: orders.number, customerId: orders.customerId, businessId: orders.businessId }).from(orders).where(eq(orders.id, id));
      if (!o) throw new NotFoundError('الطلب');
      if (!CANCELLABLE.includes(o.status)) throw new ConflictError('لا يمكن إلغاء طلب منتهٍ', 'INVALID_TRANSITION');
      await this.orders.transition(tx, id, 'cancelled', 'system', staff.id, `إلغاء من داري: ${reason}`);
      await this.audit.record(tx, { actorId: staff.id, action: 'order.cancelled_by_staff', entityType: 'order', entityId: id, businessId: o.businessId, changes: { reason, from: o.status } });
      await this.notifications.notify(
        [{ userId: o.customerId, type: 'order.cancelled', title: `أُلغي طلبك ${o.number}`, body: `ألغى فريق داري الطلب: ${reason}. أي مبلغ دُفع من المحفظة أُعيد إليها.`, data: { orderId: id } }],
        tx,
      );
    });
  }

  /** Hand the delivery to another courier, or put it back on the open board. */
  async reassign(staff: AuthUser, id: string, input: AdminReassignInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.orderId, id)).for('update');
      if (!t) throw new NotFoundError('مهمة التوصيل');
      if (!['requested', 'assigned'].includes(t.status)) throw new ConflictError('استلم المندوب الطلب ولا يمكن تغييره الآن', 'INVALID_TRANSITION');
      let courierId: string | null = null;
      if (input.phone) {
        const [c] = await tx.select({ id: users.id, role: users.role }).from(users).where(and(eq(users.phone, input.phone), isNull(users.deletedAt)));
        if (!c) throw new NotFoundError('المندوب');
        if (c.role !== 'courier' && c.role !== 'admin') throw new ValidationError('هذا الرقم ليس لمندوب توصيل');
        courierId = c.id;
      }
      await tx
        .update(deliveryTasks)
        .set(courierId ? { courierId, status: 'assigned', assignedAt: new Date() } : { courierId: null, status: 'requested', assignedAt: null })
        .where(eq(deliveryTasks.id, t.id));
      await this.audit.record(tx, { actorId: staff.id, action: 'order.reassigned', entityType: 'order', entityId: id, changes: { from: t.courierId, to: courierId } });
      const notify = [courierId, t.courierId].filter((x): x is string => !!x && x !== staff.id);
      if (courierId) {
        await this.notifications.notify(
          notify.map((u) => (u === courierId ? { userId: u, type: 'delivery.assigned', title: 'أُسندت إليك مهمة توصيل', body: 'افتح مهامك لترى التفاصيل', data: { taskId: t.id } } : { userId: u, type: 'delivery.unassigned', title: 'سُحبت منك مهمة توصيل', body: 'أعاد فريق داري إسناد المهمة', data: { taskId: t.id } })),
          tx,
        );
      }
    });
  }

  /** Goodwill credit to the customer's wallet for a problem with this order (from the adjustments account). */
  async compensate(staff: AuthUser, id: string, input: CompensateInput): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [o] = await tx.select({ number: orders.number, customerId: orders.customerId, total: orders.total }).from(orders).where(eq(orders.id, id));
      if (!o) throw new NotFoundError('الطلب');
      if (input.amount > o.total) throw new ValidationError('التعويض أكبر من قيمة الطلب');
      await this.ledger.post(tx, {
        kind: 'adjustment',
        key: `order:${id}:compensate:${crypto.randomUUID()}`,
        ref: `order:${id}`,
        createdById: staff.id,
        memo: input.reason,
        lines: [
          { account: { system: 'adjustments' }, amount: -input.amount },
          { account: { user: o.customerId }, amount: input.amount, memo: `تعويض عن الطلب ${o.number}` },
        ],
      });
      await this.audit.record(tx, { actorId: staff.id, action: 'order.compensated', entityType: 'order', entityId: id, changes: { amount: input.amount, reason: input.reason } });
      await this.notifications.notify(
        [{ userId: o.customerId, type: 'wallet.credit', title: 'تعويض من داري', body: `أضفنا ${money(input.amount)} إلى محفظتك عن الطلب ${o.number}`, data: { orderId: id } }],
        tx,
      );
    });
  }

  async addNote(staff: AuthUser, input: StaffNoteInput): Promise<StaffNote> {
    const [n] = await this.db.insert(staffNotes).values({ ...input, authorId: staff.id }).returning();
    const [me] = await this.db.select({ name: users.name, phone: users.phone }).from(users).where(eq(users.id, staff.id));
    return { id: n!.id, body: n!.body, author: me ?? null, createdAt: n!.createdAt.toISOString() };
  }
}
