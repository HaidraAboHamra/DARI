import { Inject, Injectable } from '@nestjs/common';
import { type Order, type OrderDelivery, type OrderStatus, type Page, TERMINAL_ORDER_STATUSES } from '@dari/contracts';
import { and, desc, eq, inArray, lt, type SQL } from 'drizzle-orm';
import { decodeCursor, toPage } from '../../common/pagination/cursor';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { businesses, couriers, deliveryTasks, orderItems, orders, users } from '../../infrastructure/database/schema';
import { etaOf } from '../delivery/delivery.views';

type OrderRow = {
  order: typeof orders.$inferSelect;
  businessName: string;
  businessSlug: string;
  customerName: string | null;
  customerPhone: string;
  customerVerifiedAt: Date | null;
};

/** Read model for orders. Items are loaded in one query per page (no N+1). */
@Injectable()
export class OrdersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findById(id: string, db: DbExecutor = this.db): Promise<Order | null> {
    const rows = await this.base(db).where(eq(orders.id, id)).limit(1);
    const [order] = await this.hydrate(rows, db);
    return order ?? null;
  }

  async findByIdempotencyKey(customerId: string, key: string, db: DbExecutor = this.db): Promise<Order | null> {
    const rows = await this.base(db)
      .where(and(eq(orders.customerId, customerId), eq(orders.idempotencyKey, key)))
      .limit(1);
    const [order] = await this.hydrate(rows, db);
    return order ?? null;
  }

  async list(
    filter: { customerId?: string; businessId?: string; status?: OrderStatus | undefined },
    cursor: string | undefined,
    limit: number,
  ): Promise<Page<Order>> {
    const conditions: SQL[] = [];
    if (filter.customerId) conditions.push(eq(orders.customerId, filter.customerId));
    if (filter.businessId) conditions.push(eq(orders.businessId, filter.businessId));
    if (filter.status) conditions.push(eq(orders.status, filter.status));
    const after = decodeCursor<[string]>(cursor, 1);
    if (after) conditions.push(lt(orders.id, after[0]));

    const rows = await this.base(this.db)
      .where(and(...conditions))
      .orderBy(desc(orders.id))
      .limit(limit + 1);
    const page = toPage(rows, limit, (r) => r, (r) => [r.order.id]);
    return { items: await this.hydrate(page.items, this.db), nextCursor: page.nextCursor };
  }

  private base(db: DbExecutor) {
    return db
      .select({
        order: orders,
        businessName: businesses.name,
        businessSlug: businesses.slug,
        customerName: users.name,
        customerPhone: users.phone,
        customerVerifiedAt: users.phoneVerifiedAt,
      })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .innerJoin(users, eq(users.id, orders.customerId));
  }

  private async hydrate(rows: OrderRow[], db: DbExecutor): Promise<Order[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.order.id);
    const [items, deliveries] = await Promise.all([db.select().from(orderItems).where(inArray(orderItems.orderId, ids)), this.deliveries(ids, db)]);
    const byOrder = Map.groupBy(items, (i) => i.orderId);
    return rows.map(({ order: o, businessName, businessSlug, customerName, customerPhone, customerVerifiedAt }) => ({
      id: o.id,
      number: o.number,
      businessId: o.businessId,
      businessName,
      businessSlug,
      customerId: o.customerId,
      customerName,
      status: o.status,
      fulfillment: o.fulfillment,
      items: (byOrder.get(o.id) ?? []).map((i) => ({
        productId: i.productId,
        name: i.name,
        unitPrice: i.unitPrice,
        quantity: i.quantity,
        lineTotal: i.unitPrice * i.quantity,
        options: i.options,
        note: i.note,
      })),
      subtotal: o.subtotal,
      deliveryFee: o.deliveryFee,
      deliveryOffer: o.deliveryOffer,
      discount: o.discount,
      total: o.total,
      currency: o.currency,
      payment: o.payment,
      commission: o.commission,
      deliveryBy: o.deliveryBy,
      scheduledFor: o.scheduledFor?.toISOString() ?? null,
      address: o.address,
      notes: o.notes,
      delivery: deliveries.get(o.id) ?? null,
      customerVerified: customerVerifiedAt !== null,
      // The number is for getting this order done, not for keeping.
      customerPhone: TERMINAL_ORDER_STATUSES.has(o.status) ? null : customerPhone,
      createdAt: o.createdAt.toISOString(),
      updatedAt: o.updatedAt.toISOString(),
    }));
  }

  private async deliveries(orderIds: string[], db: DbExecutor): Promise<Map<string, OrderDelivery>> {
    const rows = await db
      .select({ t: deliveryTasks, c: couriers, name: users.name, phone: users.phone })
      .from(deliveryTasks)
      .leftJoin(users, eq(users.id, deliveryTasks.courierId))
      .leftJoin(couriers, eq(couriers.userId, deliveryTasks.courierId))
      .where(inArray(deliveryTasks.orderId, orderIds));
    return new Map(
      rows.map(({ t, c, name, phone }) => {
        const live = t.status === 'assigned' || t.status === 'picked_up';
        return [t.orderId!, { id: t.id, status: t.status, provider: t.provider, courierId: t.courierId, courierName: t.courierId ? (name ?? 'المندوب') : null, courierPhone: live ? phone : null, etaMinutes: etaOf(t, c) }];
      }),
    );
  }
}
