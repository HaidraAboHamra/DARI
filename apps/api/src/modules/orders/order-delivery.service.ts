import { Injectable } from '@nestjs/common';
import { isLiveDelivery, type OrderActor, type OrderStatus } from '@dari/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { ConflictError } from '../../common/errors/app-error';
import type { DbExecutor } from '../../infrastructure/database/database.module';
import { deliveryOffers, deliveryTasks, orders } from '../../infrastructure/database/schema';
import type { Bearer } from '../wallet/order-money.service';

type OrderRow = typeof orders.$inferSelect;
type TaskChange = Partial<typeof deliveryTasks.$inferInsert>;

/**
 * Keeps an order's delivery task in step with the order, whoever moves it. Always runs inside
 * the order's own transition: the order row is locked first, then the task, then its offers.
 */
@Injectable()
export class OrderDeliveryService {
  /** Applies the change to the task and says who brought the order. */
  async follow(tx: DbExecutor, order: OrderRow, to: OrderStatus, actor: OrderActor, reason?: string): Promise<Bearer> {
    if (order.fulfillment !== 'delivery') return { provider: 'shop' };
    const [task] = await tx.select().from(deliveryTasks).where(eq(deliveryTasks.orderId, order.id)).for('update');
    if (!task) return { provider: 'shop' };
    const now = new Date();
    const change = (set: TaskChange) => tx.update(deliveryTasks).set(set).where(eq(deliveryTasks.id, task.id));

    if (to === 'ready' && (task.status === 'requested' || task.status === 'assigned')) {
      await change({ readyAt: now, dispatchAt: task.dispatchAt < now ? task.dispatchAt : now });
    }
    if (to === 'out_for_delivery' && actor === 'merchant') {
      // No courier came and the shop sends it itself; otherwise the shop confirms the handover.
      if (task.status === 'requested') await this.byShop(tx, order.id, task.id, { status: 'picked_up', pickedUpAt: now });
      else if (task.status === 'assigned') await change({ status: 'picked_up', pickedUpAt: now });
    }
    if (to === 'delivered' && actor === 'merchant') {
      if (task.provider === 'dari' && task.courierId) throw new ConflictError('المندوب يؤكد التسليم من تطبيقه', 'COURIER_CONFIRMS');
      await change({ status: 'delivered', completedAt: now, handover: 'shop' });
    }
    if ((to === 'cancelled' || to === 'rejected') && (isLiveDelivery(task.status) || task.status === 'failed')) {
      await change({ status: 'cancelled', completedAt: now, cancelReason: reason ?? null });
      await this.withdrawOffers(tx, task.id);
    }
    return task.provider === 'dari' && task.courierId
      ? { provider: 'dari', courierId: task.courierId, cashMode: task.cashMode ?? 'pay_on_pickup', commission: task.commission }
      : { provider: 'shop' };
  }

  /** From now on the shop brings this order: no offers, and nothing owed on the delivery. */
  async byShop(tx: DbExecutor, orderId: string, taskId: string, set: TaskChange): Promise<void> {
    await tx.update(deliveryTasks).set({ provider: 'shop', commission: 0, cashMode: null, ...set }).where(eq(deliveryTasks.id, taskId));
    await tx.update(orders).set({ deliveryBy: 'shop' }).where(eq(orders.id, orderId));
    await this.withdrawOffers(tx, taskId);
  }

  async withdrawOffers(tx: DbExecutor, taskId: string): Promise<void> {
    await tx
      .update(deliveryOffers)
      .set({ status: 'withdrawn', answeredAt: sql`now()` })
      .where(and(eq(deliveryOffers.taskId, taskId), eq(deliveryOffers.status, 'offered')));
  }
}
