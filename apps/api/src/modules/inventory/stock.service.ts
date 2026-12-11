import { Injectable } from '@nestjs/common';
import { roundQty, type StockMoveKind } from '@dari/contracts';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { ValidationError } from '../../common/errors/app-error';
import type { DbExecutor } from '../../infrastructure/database/database.module';
import { inventoryItems, products, stockBatches, stockLevels, stockMoves } from '../../infrastructure/database/schema';

export interface MoveInput {
  businessId: string;
  productId: string;
  warehouseId: string;
  /** Signed: + into stock, − out of stock. */
  qty: number;
  kind: StockMoveKind;
  date: string;
  /** SYP per unit for incoming stock (purchases, opening). Defaults to the current average. */
  unitCost?: number;
  lot?: string | null;
  expiresOn?: string | null;
  docType?: string;
  docId?: string;
  note?: string | null;
  createdById: string;
}

const NO_LOT = 'بدون رقم';

/**
 * The only writer of stock. Locks the product's inventory row, keeps the moving-average
 * cost, the per-warehouse level, lots (earliest expiry leaves first) and an append-only
 * movement log, and mirrors the total into `products.stock` so online ordering stops at
 * zero. Negative stock is allowed (offline POS sells first and syncs later) and reported.
 */
@Injectable()
export class StockService {
  async move(tx: DbExecutor, m: MoveInput): Promise<{ value: number; unitCost: number }> {
    const qty = roundQty(m.qty);
    if (qty === 0) return { value: 0, unitCost: 0 };

    await tx.insert(inventoryItems).values({ productId: m.productId, businessId: m.businessId }).onConflictDoNothing();
    const [item] = await tx.select().from(inventoryItems).where(eq(inventoryItems.productId, m.productId)).for('update');
    if (!item || item.businessId !== m.businessId) throw new ValidationError('الصنف لا يتبع هذا النشاط');
    await tx.insert(stockLevels).values({ productId: m.productId, warehouseId: m.warehouseId, businessId: m.businessId }).onConflictDoNothing();
    const [{ total } = { total: 0 }] = await tx
      .select({ total: sql<number>`coalesce(sum(${stockLevels.qty}), 0)` })
      .from(stockLevels)
      .where(eq(stockLevels.productId, m.productId));
    const onHand = Number(total);
    const avg = Number(item.avgCost);

    let unitCost = avg;
    if (qty > 0) {
      unitCost = m.unitCost ?? avg;
      const blended = onHand <= 0 ? unitCost : (onHand * avg + qty * unitCost) / (onHand + qty);
      if (blended !== avg) await tx.update(inventoryItems).set({ avgCost: Math.round(blended * 10_000) / 10_000 }).where(eq(inventoryItems.productId, m.productId));
    }

    const slices = await this.lotSlices(tx, m, qty, item.trackBatches);
    let value = 0;
    for (const s of slices) {
      const v = Math.round(s.qty * unitCost);
      value += v;
      await tx.insert(stockMoves).values({
        businessId: m.businessId,
        productId: m.productId,
        warehouseId: m.warehouseId,
        date: m.date,
        kind: m.kind,
        qty: s.qty,
        unitCost,
        value: v,
        batchId: s.batchId,
        docType: m.docType ?? null,
        docId: m.docId ?? null,
        note: m.note ?? null,
        createdById: m.createdById,
      });
    }

    await tx
      .update(stockLevels)
      .set({ qty: sql`${stockLevels.qty} + ${qty}` })
      .where(and(eq(stockLevels.productId, m.productId), eq(stockLevels.warehouseId, m.warehouseId)));
    await tx
      .update(products)
      .set({ stock: sql`greatest(floor(${onHand + qty}), 0)::int` })
      .where(eq(products.id, m.productId));
    return { value, unitCost };
  }

  /** Splits a movement over lots: incoming goes into one lot; outgoing takes the earliest expiry first. */
  private async lotSlices(tx: DbExecutor, m: MoveInput, qty: number, tracked: boolean): Promise<{ qty: number; batchId: string | null }[]> {
    if (!tracked && !m.lot) return [{ qty, batchId: null }];
    if (qty > 0) {
      const lot = m.lot?.trim() || NO_LOT;
      const [batch] = await tx
        .insert(stockBatches)
        .values({ businessId: m.businessId, productId: m.productId, warehouseId: m.warehouseId, lot, expiresOn: m.expiresOn ?? null, qty })
        .onConflictDoUpdate({
          target: [stockBatches.productId, stockBatches.warehouseId, stockBatches.lot],
          set: { qty: sql`${stockBatches.qty} + ${qty}`, ...(m.expiresOn && { expiresOn: m.expiresOn }) },
        })
        .returning({ id: stockBatches.id });
      return [{ qty, batchId: batch!.id }];
    }

    let need = -qty;
    const slices: { qty: number; batchId: string | null }[] = [];
    const available = await tx
      .select()
      .from(stockBatches)
      .where(
        and(
          eq(stockBatches.productId, m.productId),
          eq(stockBatches.warehouseId, m.warehouseId),
          gt(stockBatches.qty, 0),
          m.lot ? eq(stockBatches.lot, m.lot) : undefined,
        ),
      )
      .orderBy(sql`${stockBatches.expiresOn} asc nulls last`, asc(stockBatches.createdAt))
      .for('update');
    for (const b of available) {
      if (need <= 0) break;
      const take = roundQty(Math.min(need, Number(b.qty)));
      await tx.update(stockBatches).set({ qty: sql`${stockBatches.qty} - ${take}` }).where(eq(stockBatches.id, b.id));
      slices.push({ qty: -take, batchId: b.id });
      need = roundQty(need - take);
    }
    if (need > 0) slices.push({ qty: -need, batchId: null }); // sold beyond recorded lots (offline, or untracked opening stock)
    return slices;
  }
}
