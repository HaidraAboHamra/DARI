import { Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { DbExecutor } from '../../infrastructure/database/database.module';
import { erpJournalEntries, orderItems, type orders } from '../../infrastructure/database/schema';
import { PlansService } from '../directory/plans.service';
import { BooksService, todayLocal } from '../erp/books.service';
import { InventoryService } from './inventory.service';
import { StockService } from './stock.service';

type OrderRow = typeof orders.$inferSelect;
const DOC = 'order';

/**
 * Online orders in the merchant's books, for businesses with the inventory service:
 * stock (and cost of goods) leaves when the order is placed, comes back if it is
 * cancelled, and the sale is recognised when it is delivered or picked up. Runs inside
 * the order's own transaction, so stock and order status never disagree.
 */
@Injectable()
export class OrderStockService {
  constructor(
    private readonly plans: PlansService,
    private readonly books: BooksService,
    private readonly stock: StockService,
    private readonly inventory: InventoryService,
  ) {}

  private async enabled(businessId: string): Promise<boolean> {
    return (await this.plans.services(businessId)).includes('inventory');
  }

  async placed(tx: DbExecutor, order: Pick<OrderRow, 'id' | 'businessId' | 'number' | 'customerId'>): Promise<void> {
    if (!(await this.enabled(order.businessId))) return;
    await this.books.open(order.businessId, tx);
    const warehouseId = await this.inventory.defaultWarehouse(order.businessId, tx);
    const items = await tx.select({ productId: orderItems.productId, qty: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, order.id));
    const date = todayLocal();
    const { cost } = await this.stock.sell(tx, { businessId: order.businessId, warehouseId, date, direction: 1, lines: items, docType: DOC, docId: order.id, createdById: order.customerId });
    if (!cost) return;
    const cogs = await this.books.systemAccount(order.businessId, 'cogs', tx);
    const inventory = await this.books.systemAccount(order.businessId, 'inventory', tx);
    await this.books.post(
      {
        businessId: order.businessId,
        date,
        memo: `تكلفة طلب أونلاين ${order.number}`,
        source: 'stock',
        sourceId: order.id,
        createdById: order.customerId,
        lines: [
          { accountId: cogs.id, debit: cost, credit: 0 },
          { accountId: inventory.id, debit: 0, credit: cost },
        ],
      },
      tx,
    );
  }

  /** Puts the goods back and reverses their cost. A no-op for orders placed before the service. */
  async cancelled(tx: DbExecutor, order: Pick<OrderRow, 'id' | 'businessId' | 'number' | 'customerId'>, actorId: string | null): Promise<void> {
    const userId = actorId ?? order.customerId;
    const [entry] = await tx
      .select({ id: erpJournalEntries.id })
      .from(erpJournalEntries)
      .where(and(eq(erpJournalEntries.businessId, order.businessId), eq(erpJournalEntries.source, 'stock'), eq(erpJournalEntries.sourceId, order.id), isNull(erpJournalEntries.reversedById)));
    if (entry) await this.books.reverse(order.businessId, entry.id, userId, `إلغاء طلب ${order.number}`, tx);
    await this.stock.reverseDoc(tx, { businessId: order.businessId, docType: DOC, docId: order.id, date: todayLocal(), createdById: userId, note: `إلغاء طلب ${order.number}` });
  }

  /** Delivered or picked up: the sale (net of discount, without the delivery fee) is income, paid in cash. */
  async completed(tx: DbExecutor, order: OrderRow, actorId: string | null): Promise<void> {
    if (!(await this.enabled(order.businessId))) return;
    const net = order.subtotal - order.discount;
    if (net <= 0) return;
    await this.books.open(order.businessId, tx);
    const cash = await this.books.cashAccount(order.businessId, 'SYP', tx);
    const sales = await this.books.systemAccount(order.businessId, 'sales', tx);
    const discounts = await this.books.systemAccount(order.businessId, 'discounts', tx);
    const [exists] = await tx
      .select({ id: erpJournalEntries.id })
      .from(erpJournalEntries)
      .where(and(eq(erpJournalEntries.businessId, order.businessId), eq(erpJournalEntries.source, 'sale'), eq(erpJournalEntries.sourceId, order.id)));
    if (exists) return;
    await this.books.post(
      {
        businessId: order.businessId,
        date: todayLocal(),
        memo: `طلب أونلاين ${order.number}`,
        source: 'sale',
        sourceId: order.id,
        createdById: actorId ?? order.customerId,
        lines: [
          { accountId: cash.id, debit: net, credit: 0 },
          { accountId: discounts.id, debit: order.discount, credit: 0 },
          { accountId: sales.id, debit: 0, credit: order.subtotal },
        ],
      },
      tx,
    );
  }
}
