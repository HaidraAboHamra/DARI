import { Injectable } from '@nestjs/common';
import { roundQty, type StockMoveKind } from '@dari/contracts';
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { ValidationError } from '../../common/errors/app-error';
import type { DbExecutor } from '../../infrastructure/database/database.module';
import { inventoryItems, products, recipeLines, stockBatches, stockLevels, stockMoves } from '../../infrastructure/database/schema';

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

export interface MoveResult {
  /** SYP value of the movement (signed like qty). */
  value: number;
  unitCost: number;
  /** Total on hand across warehouses after the movement. */
  onHand: number;
  /** Quantity taken from lots already past their expiry (sales only reach them when nothing else is left). */
  expired?: number;
}

export interface SellInput {
  businessId: string;
  warehouseId: string;
  date: string;
  /** +1 sells (stock out), −1 takes back (stock in at `unitCost` of the line). */
  direction: 1 | -1;
  lines: { productId: string; qty: number; unitCost?: number }[];
  docType: string;
  docId: string;
  createdById: string;
}

export interface SellResult {
  /** SYP cost of goods moved, always ≥ 0. */
  cost: number;
  /** Cost per unit of each line, in input order. */
  unitCosts: number[];
  /** Something went below zero (sold more than recorded). */
  negative: boolean;
  /** Some of it came out of an expired lot. */
  expired: boolean;
}

const NO_LOT = 'بدون رقم';

/** Arrivals that make an unlimited catalog item a counted one (a refund or reversal does not). */
const STARTS_TRACKING: ReadonlySet<StockMoveKind> = new Set(['opening', 'purchase', 'adjustment', 'count', 'transfer_in']);

const OPPOSITE: Readonly<Record<StockMoveKind, StockMoveKind>> = {
  opening: 'adjustment',
  purchase: 'purchase_return',
  purchase_return: 'purchase',
  sale: 'sale_return',
  sale_return: 'sale',
  adjustment: 'adjustment',
  count: 'count',
  transfer_in: 'transfer_out',
  transfer_out: 'transfer_in',
  consumption: 'consumption',
  waste: 'adjustment',
};

/**
 * The only writer of stock. Locks the product's inventory row, keeps the moving-average
 * cost, the per-warehouse level, lots (earliest expiry leaves first) and an append-only
 * movement log, and mirrors the total into `products.stock` so online ordering stops at
 * zero. Negative stock is allowed (offline POS sells first and syncs later) and reported.
 */
@Injectable()
export class StockService {
  async move(tx: DbExecutor, m: MoveInput): Promise<MoveResult> {
    const qty = roundQty(m.qty);
    if (qty === 0) return { value: 0, unitCost: 0, onHand: 0 };

    const adopted = await tx.insert(inventoryItems).values({ productId: m.productId, businessId: m.businessId }).onConflictDoNothing().returning({ id: inventoryItems.productId });
    if (adopted.length) await this.adoptCatalogStock(tx, m);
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
    const expired = roundQty(slices.reduce((sum, sl) => sum + (sl.expired ? -sl.qty : 0), 0));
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
      // An untracked (unlimited) item starts being counted only when real stock arrives.
      .where(and(eq(products.id, m.productId), qty > 0 && STARTS_TRACKING.has(m.kind) ? undefined : sql`${products.stock} is not null`));
    return { value, unitCost, onHand: roundQty(onHand + qty), expired };
  }

  /**
   * First movement of a product the merchant already counted by hand in the catalog:
   * that number becomes its opening stock (at zero cost until a count or purchase prices it),
   * so turning the inventory service on never empties the shop.
   */
  private async adoptCatalogStock(tx: DbExecutor, m: MoveInput): Promise<void> {
    const [p] = await tx.select({ stock: products.stock, businessId: products.businessId }).from(products).where(eq(products.id, m.productId));
    if (!p || p.businessId !== m.businessId || !p.stock || p.stock <= 0) return;
    const [{ any } = { any: 0 }] = await tx.select({ any: sql<number>`count(*)` }).from(stockMoves).where(eq(stockMoves.productId, m.productId));
    if (Number(any)) return;
    await this.move(tx, { ...m, qty: p.stock, kind: 'opening', unitCost: 0, lot: null, expiresOn: null, docType: 'catalog', docId: undefined, note: 'رصيد سابق من الكتالوج' });
  }

  /**
   * Stock side of a sale or its return. A product with a recipe consumes its ingredients
   * instead of itself (a sandwich uses bread and meat); returned recipe items are not
   * restocked, since prepared food does not go back on the shelf.
   */
  async sell(tx: DbExecutor, s: SellInput): Promise<SellResult> {
    const ids = [...new Set(s.lines.map((l) => l.productId))];
    const recipe = ids.length ? await tx.select().from(recipeLines).where(inArray(recipeLines.productId, ids)) : [];
    let cost = 0;
    let negative = false;
    let expired = false;
    const unitCosts: number[] = [];
    for (const line of s.lines) {
      const ingredients = recipe.filter((r) => r.productId === line.productId);
      const base = { businessId: s.businessId, warehouseId: s.warehouseId, date: s.date, docType: s.docType, docId: s.docId, createdById: s.createdById };
      let lineCost = 0;
      if (ingredients.length) {
        if (s.direction === -1) {
          unitCosts.push(0);
          continue;
        }
        for (const ing of ingredients) {
          const r = await this.move(tx, { ...base, productId: ing.ingredientId, qty: -roundQty(line.qty * Number(ing.qty)), kind: 'consumption', note: 'استهلاك وصفة' });
          lineCost -= r.value;
          negative ||= r.onHand < 0;
          expired ||= !!r.expired;
        }
      } else if (s.direction === 1) {
        const r = await this.move(tx, { ...base, productId: line.productId, qty: -line.qty, kind: 'sale' });
        lineCost = -r.value;
        negative ||= r.onHand < 0;
        expired ||= !!r.expired;
      } else {
        const r = await this.move(tx, { ...base, productId: line.productId, qty: line.qty, kind: 'sale_return', unitCost: line.unitCost });
        lineCost = r.value;
      }
      cost += lineCost;
      unitCosts.push(line.qty ? Math.round((lineCost / line.qty) * 10_000) / 10_000 : 0);
    }
    return { cost, unitCosts, negative, expired };
  }

  /**
   * Undoes every movement of a document (voided invoice, cancelled order) at the cost it
   * left with, so the average cost and the books stay consistent. Returns the SYP value
   * put back into stock (≥ 0 when the document had taken stock out).
   */
  async reverseDoc(tx: DbExecutor, r: { businessId: string; docType: string; docId: string; date: string; createdById: string; note: string }): Promise<number> {
    const moves = await tx
      .select({ m: stockMoves, lot: stockBatches.lot })
      .from(stockMoves)
      .leftJoin(stockBatches, eq(stockBatches.id, stockMoves.batchId))
      .where(and(eq(stockMoves.businessId, r.businessId), eq(stockMoves.docType, r.docType), eq(stockMoves.docId, r.docId)));
    let value = 0;
    for (const { m, lot } of moves) {
      const res = await this.move(tx, {
        businessId: r.businessId,
        productId: m.productId,
        warehouseId: m.warehouseId,
        qty: -Number(m.qty),
        kind: OPPOSITE[m.kind],
        date: r.date,
        unitCost: Number(m.unitCost),
        lot,
        docType: `${r.docType}_void`,
        docId: r.docId,
        note: r.note,
        createdById: r.createdById,
      });
      value += res.value;
    }
    return value;
  }

  /**
   * Splits a movement over lots: incoming goes into one lot; outgoing takes the earliest
   * expiry first (FEFO). A sale passes over lots already expired on its date while good
   * ones remain, and reports what it still had to take from them (docs/RETAIL.md §2).
   */
  private async lotSlices(tx: DbExecutor, m: MoveInput, qty: number, tracked: boolean): Promise<{ qty: number; batchId: string | null; expired?: boolean }[]> {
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
    const slices: { qty: number; batchId: string | null; expired?: boolean }[] = [];
    const selling = m.kind === 'sale' || m.kind === 'consumption';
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
      .orderBy(
        ...(selling ? [sql`coalesce(${stockBatches.expiresOn} < ${m.date}::date, false) asc`] : []),
        sql`${stockBatches.expiresOn} asc nulls last`,
        asc(stockBatches.createdAt),
      )
      .for('update');
    for (const b of available) {
      if (need <= 0) break;
      const take = roundQty(Math.min(need, Number(b.qty)));
      await tx.update(stockBatches).set({ qty: sql`${stockBatches.qty} - ${take}` }).where(eq(stockBatches.id, b.id));
      slices.push({ qty: -take, batchId: b.id, expired: selling && !!b.expiresOn && b.expiresOn < m.date });
      need = roundQty(need - take);
    }
    if (need > 0) slices.push({ qty: -need, batchId: null }); // sold beyond recorded lots (offline, or untracked opening stock)
    return slices;
  }
}
