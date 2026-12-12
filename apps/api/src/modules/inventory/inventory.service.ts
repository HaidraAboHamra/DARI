import { Inject, Injectable } from '@nestjs/common';
import {
  type CreatePurchaseInput,
  DEFAULT_SCALE,
  daysUntil,
  EXPIRY_BUCKETS,
  type ExpiryReport,
  expiryBucket,
  type RetailSettings,
  type RetailSettingsInput,
  type InventoryItem,
  type InventorySummary,
  type PurchaseInvoice,
  type RecipeInput,
  roundQty,
  type StockAdjustInput,
  type StockBatch,
  type StockCountInput,
  type StockMove,
  type StockMoveKind,
  type StockQuery,
  type StockTransferInput,
  toBase,
  toMinor,
  type UpsertItemInput,
  usdToSypPrice,
  type Warehouse,
  type WarehouseInput,
} from '@dari/contracts';
import { and, asc, desc, eq, gt, ilike, inArray, isNull, or, type SQL, sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  erpParties,
  inventoryItems,
  productBarcodes,
  products,
  purchaseInvoices,
  purchaseLines,
  recipeLines,
  retailSettings,
  stockBatches,
  stockLevels,
  stockMoves,
  warehouses,
} from '../../infrastructure/database/schema';
import { BusinessAccessService } from '../directory/business-access.service';
import type { BusinessPermission } from '../directory/business-permissions';
import { PlansService } from '../directory/plans.service';
import { CatalogService } from '../catalog/catalog.service';
import { BooksService, todayLocal } from '../erp/books.service';
import { AuditService } from '../platform/audit.service';
import { StockService } from './stock.service';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';

const EXPIRY_WINDOW_DAYS = 30;

function constraintOf(err: unknown): string {
  const e = err as { constraint?: string; cause?: { constraint?: string } } | null;
  return e?.constraint ?? e?.cause?.constraint ?? '';
}

/** Inventory & purchasing (docs/MERCHANT_ERP.md §3–4). Money effects post through BooksService. */
@Injectable()
export class InventoryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly stock: StockService,
    private readonly books: BooksService,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly audit: AuditService,
    private readonly catalog: CatalogService,
  ) {}

  private async guard(user: AuthUser, businessId: string, permission: BusinessPermission): Promise<void> {
    await this.access.require(user, businessId, permission);
    await this.plans.assertService(businessId, 'inventory');
    await this.books.open(businessId);
    await this.defaultWarehouse(businessId);
  }

  async defaultWarehouse(businessId: string, db: DbExecutor = this.db): Promise<string> {
    const [found] = await db.select({ id: warehouses.id }).from(warehouses).where(and(eq(warehouses.businessId, businessId), eq(warehouses.isDefault, true)));
    if (found) return found.id;
    await db.insert(warehouses).values({ businessId, name: 'المحل', isDefault: true }).onConflictDoNothing();
    const [row] = await db.select({ id: warehouses.id }).from(warehouses).where(and(eq(warehouses.businessId, businessId), eq(warehouses.isDefault, true)));
    return row!.id;
  }

  private async warehouseOf(businessId: string, id: string | undefined, db: DbExecutor): Promise<string> {
    if (!id) return this.defaultWarehouse(businessId, db);
    const [w] = await db.select().from(warehouses).where(and(eq(warehouses.businessId, businessId), eq(warehouses.id, id)));
    if (!w || !w.isActive) throw new NotFoundError('المستودع');
    return w.id;
  }

  private async assertProducts(businessId: string, ids: string[], db: DbExecutor): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    const rows = await db
      .select({ id: products.id, name: products.name })
      .from(products)
      .where(and(eq(products.businessId, businessId), inArray(products.id, unique), isNull(products.deletedAt)));
    if (rows.length !== unique.length) throw new NotFoundError('الصنف');
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  // ── Warehouses ─────────────────────────────────────────────────────────────
  async warehouses(user: AuthUser, businessId: string): Promise<Warehouse[]> {
    await this.guard(user, businessId, 'inventory.view');
    const rows = await this.db.select().from(warehouses).where(eq(warehouses.businessId, businessId)).orderBy(desc(warehouses.isDefault), asc(warehouses.name));
    return rows.map((w) => ({ id: w.id, name: w.name, isDefault: w.isDefault, isActive: w.isActive }));
  }

  async createWarehouse(user: AuthUser, businessId: string, input: WarehouseInput): Promise<Warehouse> {
    await this.guard(user, businessId, 'inventory.write');
    const [w] = await this.db.insert(warehouses).values({ businessId, name: input.name }).returning();
    return { id: w!.id, name: w!.name, isDefault: false, isActive: true };
  }

  // ── Items ──────────────────────────────────────────────────────────────────
  async items(user: AuthUser, businessId: string, q: StockQuery): Promise<InventoryItem[]> {
    await this.guard(user, businessId, 'inventory.view');
    return this.itemRows(businessId, q);
  }

  async itemRows(businessId: string, q: StockQuery, ids?: string[]): Promise<InventoryItem[]> {
    const where: SQL[] = [
      eq(products.businessId, businessId),
      isNull(products.deletedAt),
      // A shirt with sizes holds no stock itself: its sizes are the items.
      sql`not exists (select 1 from ${products} c where c.parent_id = ${products.id} and c.deleted_at is null)`,
    ];
    if (ids) where.push(inArray(products.id, ids));
    if (q.barcode) {
      where.push(inArray(products.id, this.db.select({ id: productBarcodes.productId }).from(productBarcodes).where(and(eq(productBarcodes.businessId, businessId), eq(productBarcodes.barcode, q.barcode)))));
    }
    if (q.q) {
      where.push(
        or(
          ilike(products.name, `%${q.q}%`),
          ilike(inventoryItems.sku, `%${q.q}%`),
          ilike(inventoryItems.genericName, `%${q.q}%`),
          eq(inventoryItems.plu, q.q),
          inArray(products.id, this.db.select({ id: productBarcodes.productId }).from(productBarcodes).where(and(eq(productBarcodes.businessId, businessId), eq(productBarcodes.barcode, q.q)))),
        )!,
      );
    }
    const rows = await this.db
      .select({ p: products, i: inventoryItems })
      .from(products)
      .leftJoin(inventoryItems, eq(inventoryItems.productId, products.id))
      .where(and(...where))
      .orderBy(asc(products.section), asc(products.sortOrder), asc(products.name))
      .limit(1000);
    if (!rows.length) return [];
    const productIds = rows.map((r) => r.p.id);
    const [levels, codes, recipes, expiries] = await Promise.all([
      this.db
        .select({ productId: stockLevels.productId, warehouseId: stockLevels.warehouseId, name: warehouses.name, qty: stockLevels.qty })
        .from(stockLevels)
        .innerJoin(warehouses, eq(warehouses.id, stockLevels.warehouseId))
        .where(inArray(stockLevels.productId, productIds)),
      this.db.select().from(productBarcodes).where(inArray(productBarcodes.productId, productIds)),
      this.db
        .select({ productId: recipeLines.productId, ingredientId: recipeLines.ingredientId, qty: recipeLines.qty, name: products.name })
        .from(recipeLines)
        .innerJoin(products, eq(products.id, recipeLines.ingredientId))
        .where(inArray(recipeLines.productId, productIds)),
      this.db
        .select({ productId: stockBatches.productId, next: sql<string | null>`min(${stockBatches.expiresOn})::text` })
        .from(stockBatches)
        .where(and(inArray(stockBatches.productId, productIds), gt(stockBatches.qty, 0)))
        .groupBy(stockBatches.productId),
    ]);
    const items = rows.map(({ p, i }) => {
      const own = levels.filter((l) => l.productId === p.id && (!q.warehouseId || l.warehouseId === q.warehouseId));
      const qty = roundQty(own.reduce((s, l) => s + Number(l.qty), 0));
      const avgCost = Number(i?.avgCost ?? 0);
      const reorderLevel = i?.reorderLevel ?? null;
      return {
        product: { id: p.id, name: p.name, price: p.price, imageUrl: p.imageUrl, section: p.section, isAvailable: p.isAvailable },
        sku: i?.sku ?? null,
        barcodes: codes.filter((c) => c.productId === p.id).map((c) => c.barcode),
        unit: i?.unit ?? 'piece',
        soldByWeight: i?.soldByWeight ?? false,
        priceUsd: i?.priceUsd ?? null,
        reorderLevel,
        trackBatches: i?.trackBatches ?? false,
        avgCost,
        qty,
        levels: own.map((l) => ({ warehouseId: l.warehouseId, warehouse: l.name, qty: Number(l.qty) })),
        value: Math.round(qty * avgCost),
        low: reorderLevel !== null && qty <= reorderLevel,
        plu: i?.plu ?? null,
        genericName: i?.genericName ?? null,
        rxOnly: i?.rxOnly ?? false,
        nextExpiry: expiries.find((e) => e.productId === p.id)?.next ?? null,
        recipe: recipes.filter((r) => r.productId === p.id).map((r) => ({ productId: r.ingredientId, name: r.name, qty: Number(r.qty) })),
      } satisfies InventoryItem;
    });
    return q.low ? items.filter((i) => i.low || i.qty < 0) : items;
  }

  async upsertItem(user: AuthUser, businessId: string, productId: string, input: UpsertItemInput): Promise<InventoryItem> {
    await this.guard(user, businessId, 'inventory.write');
    await this.db.transaction(async (tx) => {
      await this.assertProducts(businessId, [productId], tx);
      const [child] = await tx.select({ id: products.id }).from(products).where(and(eq(products.parentId, productId), isNull(products.deletedAt))).limit(1);
      if (child) throw new ValidationError('لهذا المنتج مقاسات وألوان: اضبط مخزون كل واحد منها على حدة');
      const priceUsd = input.priceUsd === undefined ? undefined : input.priceUsd === null ? null : toMinor(input.priceUsd, 'USD');
      const values = {
        sku: input.sku || null,
        unit: input.unit,
        ...(input.soldByWeight !== undefined && { soldByWeight: input.soldByWeight }),
        ...(priceUsd !== undefined && { priceUsd }),
        ...(input.reorderLevel !== undefined && { reorderLevel: input.reorderLevel }),
        ...(input.trackBatches !== undefined && { trackBatches: input.trackBatches }),
        ...(input.plu !== undefined && { plu: input.plu || null }),
        ...(input.genericName !== undefined && { genericName: input.genericName || null }),
        ...(input.rxOnly !== undefined && { rxOnly: input.rxOnly }),
      };
      await tx
        .insert(inventoryItems)
        .values({ productId, businessId, ...values })
        .onConflictDoUpdate({ target: inventoryItems.productId, set: values })
        .catch((err: unknown) => {
          if (isUniqueViolation(err)) {
            if (constraintOf(err).includes('plu')) throw new ConflictError(`رقم الميزان ${input.plu} مستخدم لصنف آخر`, 'PLU_TAKEN');
            throw new ConflictError(`الرمز ${input.sku} مستخدم لصنف آخر`, 'SKU_TAKEN');
          }
          throw err;
        });
      if (input.barcodes) {
        const taken = input.barcodes.length
          ? await tx
              .select({ barcode: productBarcodes.barcode, productId: productBarcodes.productId })
              .from(productBarcodes)
              .where(and(eq(productBarcodes.businessId, businessId), inArray(productBarcodes.barcode, input.barcodes)))
          : [];
        const clash = taken.find((t) => t.productId !== productId);
        if (clash) throw new ConflictError(`الباركود ${clash.barcode} مسجّل لصنف آخر`, 'BARCODE_TAKEN');
        await tx.delete(productBarcodes).where(eq(productBarcodes.productId, productId));
        if (input.barcodes.length) await tx.insert(productBarcodes).values([...new Set(input.barcodes)].map((barcode) => ({ businessId, barcode, productId })));
      }
      if (priceUsd) {
        const rate = await this.books.rate(businessId, 'USD', todayLocal(), tx).catch(() => null);
        if (rate) await tx.update(products).set({ price: usdToSypPrice(priceUsd, rate) }).where(eq(products.id, productId));
      }
    });
    await this.catalog.invalidateMenu(businessId);
    return (await this.itemRows(businessId, {}, [productId]))[0]!;
  }

  async setRecipe(user: AuthUser, businessId: string, productId: string, input: RecipeInput): Promise<InventoryItem> {
    await this.guard(user, businessId, 'inventory.write');
    if (input.ingredients.some((i) => i.productId === productId)) throw new ValidationError('لا يكون الصنف مكوّناً لنفسه');
    await this.db.transaction(async (tx) => {
      await this.assertProducts(businessId, [productId, ...input.ingredients.map((i) => i.productId)], tx);
      await tx.delete(recipeLines).where(eq(recipeLines.productId, productId));
      if (input.ingredients.length) await tx.insert(recipeLines).values(input.ingredients.map((i) => ({ productId, ingredientId: i.productId, qty: i.qty })));
    });
    return (await this.itemRows(businessId, {}, [productId]))[0]!;
  }

  // ── Purchases ──────────────────────────────────────────────────────────────
  async createPurchase(user: AuthUser, businessId: string, input: CreatePurchaseInput): Promise<PurchaseInvoice> {
    await this.guard(user, businessId, 'inventory.write');
    const id = uuidv7();
    await this.db.transaction(async (tx) => {
      const [supplier] = await tx.select().from(erpParties).where(and(eq(erpParties.businessId, businessId), eq(erpParties.id, input.partyId)));
      if (!supplier) throw new NotFoundError('المورد');
      if (supplier.kind === 'customer') throw new ValidationError(`«${supplier.name}» مسجّل كزبون وليس مورداً`);
      const warehouseId = await this.warehouseOf(businessId, input.warehouseId, tx);
      await this.assertProducts(businessId, input.lines.map((l) => l.productId), tx);
      const date = input.date ?? todayLocal();
      const rate = input.rate ?? (await this.books.rate(businessId, input.currency, date, tx));

      const lines = input.lines.map((l) => {
        const unitPrice = toMinor(l.unitPrice, input.currency);
        return { ...l, unitPrice, lineTotal: Math.round(unitPrice * l.qty) };
      });
      const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
      const discount = toMinor(input.discount ?? 0, input.currency);
      if (discount > subtotal) throw new ValidationError('الخصم أكبر من قيمة الفاتورة');
      const total = subtotal - discount;
      const paid = toMinor(input.paid ?? 0, input.currency);
      if (paid > total) throw new ValidationError('المدفوع أكبر من قيمة الفاتورة');
      const baseTotal = toBase(total, input.currency, rate);
      const discountShare = subtotal ? total / subtotal : 0;

      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`purchase:${businessId}`}, 0))`);
      const [{ next } = { next: 1 }] = await tx
        .select({ next: sql<number>`coalesce(max(${purchaseInvoices.number}), 0) + 1` })
        .from(purchaseInvoices)
        .where(eq(purchaseInvoices.businessId, businessId));

      const inventory = await this.books.systemAccount(businessId, 'inventory', tx);
      const payable = await this.books.systemAccount(businessId, 'payable', tx);
      const money = { currency: input.currency, rate };
      const postLines = [
        { accountId: inventory.id, debit: baseTotal, credit: 0, ...money, amountCurrency: total },
        { accountId: payable.id, partyId: supplier.id, debit: 0, credit: baseTotal, ...money, amountCurrency: total },
      ];
      if (paid > 0) {
        const cash = input.cashAccountId ? await this.books.account(businessId, input.cashAccountId, tx) : await this.books.cashAccount(businessId, input.currency, tx);
        if (cash.type !== 'asset' || cash.currency !== input.currency) throw new ValidationError(`اختر صندوقاً بعملة ${input.currency}`);
        const basePaid = toBase(paid, input.currency, rate);
        postLines.push(
          { accountId: payable.id, partyId: supplier.id, debit: basePaid, credit: 0, ...money, amountCurrency: paid },
          { accountId: cash.id, debit: 0, credit: basePaid, ...money, amountCurrency: paid },
        );
      }
      const entry = await this.books.post(
        { businessId, date, memo: `فاتورة شراء رقم ${next} من ${supplier.name}`, source: 'purchase', sourceId: id, createdById: user.id, lines: postLines },
        tx,
      );
      await tx.insert(purchaseInvoices).values({
        id,
        businessId,
        number: Number(next),
        date,
        partyId: supplier.id,
        warehouseId,
        currency: input.currency,
        rate,
        subtotal,
        discount,
        total,
        baseTotal,
        paid,
        supplierRef: input.supplierRef ?? null,
        note: input.note ?? null,
        entryId: entry.id,
        createdById: user.id,
      });
      await tx.insert(purchaseLines).values(
        lines.map((l) => ({ invoiceId: id, productId: l.productId, qty: l.qty, unitPrice: l.unitPrice, lot: l.lot ?? null, expiresOn: l.expiresOn ?? null })),
      );
      for (const l of lines) {
        await this.stock.move(tx, {
          businessId,
          productId: l.productId,
          warehouseId,
          qty: l.qty,
          kind: 'purchase',
          date,
          unitCost: (toBase(l.unitPrice, input.currency, rate) * discountShare),
          lot: l.lot,
          expiresOn: l.expiresOn,
          docType: 'purchase',
          docId: id,
          createdById: user.id,
        });
      }
    });
    await this.catalog.invalidateMenu(businessId);
    return (await this.purchaseRows(businessId, [id]))[0]!;
  }

  async voidPurchase(user: AuthUser, businessId: string, purchaseId: string): Promise<PurchaseInvoice> {
    await this.guard(user, businessId, 'inventory.write');
    await this.db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(purchaseInvoices)
        .where(and(eq(purchaseInvoices.businessId, businessId), eq(purchaseInvoices.id, purchaseId)))
        .for('update');
      if (!inv) throw new NotFoundError('فاتورة الشراء');
      if (inv.voidedAt) throw new ConflictError('الفاتورة ملغاة مسبقاً', 'ALREADY_VOID');
      await this.books.reverse(businessId, inv.entryId, user.id, `إلغاء فاتورة شراء ${inv.number}`, tx);
      const lines = await tx.select().from(purchaseLines).where(eq(purchaseLines.invoiceId, inv.id));
      for (const l of lines) {
        await this.stock.move(tx, {
          businessId,
          productId: l.productId,
          warehouseId: inv.warehouseId,
          qty: -Number(l.qty),
          kind: 'purchase_return',
          date: todayLocal() > inv.date ? todayLocal() : inv.date,
          lot: l.lot,
          docType: 'purchase',
          docId: inv.id,
          note: 'إلغاء فاتورة',
          createdById: user.id,
        });
      }
      await tx.update(purchaseInvoices).set({ voidedAt: sql`now()` }).where(eq(purchaseInvoices.id, inv.id));
      await this.audit.record(tx, { actorId: user.id, action: 'inventory.purchase.void', entityType: 'purchase_invoice', entityId: inv.id, businessId });
    });
    await this.catalog.invalidateMenu(businessId);
    return (await this.purchaseRows(businessId, [purchaseId]))[0]!;
  }

  async purchases(user: AuthUser, businessId: string): Promise<PurchaseInvoice[]> {
    await this.guard(user, businessId, 'inventory.view');
    const ids = await this.db
      .select({ id: purchaseInvoices.id })
      .from(purchaseInvoices)
      .where(eq(purchaseInvoices.businessId, businessId))
      .orderBy(desc(purchaseInvoices.number))
      .limit(100);
    return this.purchaseRows(businessId, ids.map((r) => r.id));
  }

  private async purchaseRows(businessId: string, ids: string[]): Promise<PurchaseInvoice[]> {
    if (!ids.length) return [];
    const rows = await this.db
      .select({ inv: purchaseInvoices, supplier: erpParties.name, warehouse: warehouses.name })
      .from(purchaseInvoices)
      .innerJoin(erpParties, eq(erpParties.id, purchaseInvoices.partyId))
      .innerJoin(warehouses, eq(warehouses.id, purchaseInvoices.warehouseId))
      .where(and(eq(purchaseInvoices.businessId, businessId), inArray(purchaseInvoices.id, ids)))
      .orderBy(desc(purchaseInvoices.number));
    const lines = await this.db
      .select({ l: purchaseLines, name: products.name })
      .from(purchaseLines)
      .innerJoin(products, eq(products.id, purchaseLines.productId))
      .where(inArray(purchaseLines.invoiceId, ids));
    return rows.map(({ inv, supplier, warehouse }) => ({
      id: inv.id,
      number: inv.number,
      date: inv.date,
      supplier: { id: inv.partyId, name: supplier },
      warehouse: { id: inv.warehouseId, name: warehouse },
      currency: inv.currency,
      rate: Number(inv.rate),
      subtotal: inv.subtotal,
      discount: inv.discount,
      total: inv.total,
      baseTotal: inv.baseTotal,
      paid: inv.paid,
      supplierRef: inv.supplierRef,
      note: inv.note,
      voidedAt: inv.voidedAt?.toISOString() ?? null,
      lines: lines
        .filter((l) => l.l.invoiceId === inv.id)
        .map(({ l, name }) => ({
          product: { id: l.productId, name },
          qty: Number(l.qty),
          unitPrice: l.unitPrice,
          lineTotal: Math.round(l.unitPrice * Number(l.qty)),
          lot: l.lot,
          expiresOn: l.expiresOn,
        })),
      createdAt: inv.createdAt.toISOString(),
    }));
  }

  // ── Counts, adjustments, transfers ─────────────────────────────────────────
  /** Physical count: the difference with the books becomes a «فرق جرد» movement and entry. */
  async count(user: AuthUser, businessId: string, input: StockCountInput): Promise<{ docId: string; lines: number; value: number }> {
    await this.guard(user, businessId, 'inventory.write');
    const docId = uuidv7();
    const value = await this.db.transaction(async (tx) => {
      const warehouseId = await this.warehouseOf(businessId, input.warehouseId, tx);
      await this.assertProducts(businessId, input.lines.map((l) => l.productId), tx);
      const date = input.date ?? todayLocal();
      let total = 0;
      for (const l of input.lines) {
        const [level] = await tx
          .select({ qty: stockLevels.qty })
          .from(stockLevels)
          .where(and(eq(stockLevels.productId, l.productId), eq(stockLevels.warehouseId, warehouseId)));
        const diff = roundQty(l.counted - Number(level?.qty ?? 0));
        if (diff === 0) continue;
        total += (await this.stock.move(tx, { businessId, productId: l.productId, warehouseId, qty: diff, kind: 'count', date, docType: 'count', docId, note: input.note, createdById: user.id })).value;
      }
      await this.postStockValue(tx, businessId, user.id, date, total, 'inventory_adjust', `فرق جرد ${input.note ?? ''}`.trim(), docId);
      return total;
    });
    await this.catalog.invalidateMenu(businessId);
    return { docId, lines: input.lines.length, value };
  }

  async adjust(user: AuthUser, businessId: string, input: StockAdjustInput): Promise<{ docId: string; value: number }> {
    await this.guard(user, businessId, 'inventory.write');
    const docId = uuidv7();
    const kind: StockMoveKind = input.reason === 'opening' ? 'opening' : input.reason === 'correction' || input.reason === 'gift' ? 'adjustment' : 'waste';
    if (kind === 'waste' && input.lines.some((l) => l.qty > 0)) throw new ValidationError('التالف يُنقص المخزون فقط');
    const value = await this.db.transaction(async (tx) => {
      const warehouseId = await this.warehouseOf(businessId, input.warehouseId, tx);
      await this.assertProducts(businessId, input.lines.map((l) => l.productId), tx);
      const date = input.date ?? todayLocal();
      let total = 0;
      for (const l of input.lines) {
        total += (
          await this.stock.move(tx, {
            businessId,
            productId: l.productId,
            warehouseId,
            qty: l.qty,
            kind,
            date,
            unitCost: l.unitCost,
            lot: l.lot,
            expiresOn: l.expiresOn,
            docType: 'adjustment',
            docId,
            note: input.note,
            createdById: user.id,
          })
        ).value;
      }
      const other = input.reason === 'opening' ? 'opening_balance' : 'inventory_adjust';
      await this.postStockValue(tx, businessId, user.id, date, total, other, input.reason === 'opening' ? 'رصيد مخزون افتتاحي' : `تسوية مخزون: ${input.note ?? input.reason}`, docId);
      return total;
    });
    await this.catalog.invalidateMenu(businessId);
    return { docId, value };
  }

  /** Inventory value change against its counter-account (+ value: Dr inventory). */
  private async postStockValue(tx: DbExecutor, businessId: string, userId: string, date: string, value: number, other: 'inventory_adjust' | 'opening_balance', memo: string, docId: string) {
    if (!value) return;
    const inventory = await this.books.systemAccount(businessId, 'inventory', tx);
    const counter = await this.books.systemAccount(businessId, other, tx);
    const amount = Math.abs(value);
    const [debit, credit] = value > 0 ? [inventory.id, counter.id] : [counter.id, inventory.id];
    await this.books.post(
      { businessId, date, memo, source: 'stock', sourceId: docId, createdById: userId, lines: [{ accountId: debit, debit: amount, credit: 0 }, { accountId: credit, debit: 0, credit: amount }] },
      tx,
    );
  }

  async transfer(user: AuthUser, businessId: string, input: StockTransferInput): Promise<{ docId: string }> {
    await this.guard(user, businessId, 'inventory.write');
    const docId = uuidv7();
    await this.db.transaction(async (tx) => {
      const from = await this.warehouseOf(businessId, input.from, tx);
      const to = await this.warehouseOf(businessId, input.to, tx);
      await this.assertProducts(businessId, input.lines.map((l) => l.productId), tx);
      const date = input.date ?? todayLocal();
      for (const l of input.lines) {
        const base = { businessId, productId: l.productId, date, docType: 'transfer', docId, createdById: user.id };
        await this.stock.move(tx, { ...base, warehouseId: from, qty: -l.qty, kind: 'transfer_out' });
        await this.stock.move(tx, { ...base, warehouseId: to, qty: l.qty, kind: 'transfer_in' });
      }
    });
    return { docId };
  }

  // ── Reports ────────────────────────────────────────────────────────────────
  async moves(user: AuthUser, businessId: string, productId?: string): Promise<StockMove[]> {
    await this.guard(user, businessId, 'inventory.view');
    const rows = await this.db
      .select({ m: stockMoves, product: products.name, warehouse: warehouses.name, lot: stockBatches.lot })
      .from(stockMoves)
      .innerJoin(products, eq(products.id, stockMoves.productId))
      .innerJoin(warehouses, eq(warehouses.id, stockMoves.warehouseId))
      .leftJoin(stockBatches, eq(stockBatches.id, stockMoves.batchId))
      .where(and(eq(stockMoves.businessId, businessId), productId ? eq(stockMoves.productId, productId) : undefined))
      .orderBy(desc(stockMoves.id))
      .limit(300);
    return rows.map(({ m, product, warehouse, lot }) => ({
      id: m.id,
      date: m.date,
      kind: m.kind,
      product: { id: m.productId, name: product },
      warehouse: { id: m.warehouseId, name: warehouse },
      qty: Number(m.qty),
      unitCost: Number(m.unitCost),
      value: m.value,
      lot,
      docType: m.docType,
      docId: m.docId,
      note: m.note,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  async batches(user: AuthUser, businessId: string, withinDays?: number): Promise<StockBatch[]> {
    await this.guard(user, businessId, 'inventory.view');
    const today = todayLocal();
    const rows = await this.db
      .select({ b: stockBatches, product: products.name, warehouse: warehouses.name })
      .from(stockBatches)
      .innerJoin(products, eq(products.id, stockBatches.productId))
      .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
      .where(
        and(
          eq(stockBatches.businessId, businessId),
          gt(stockBatches.qty, 0),
          withinDays !== undefined ? sql`${stockBatches.expiresOn} <= ${today}::date + ${withinDays}::int` : undefined,
        ),
      )
      .orderBy(sql`${stockBatches.expiresOn} asc nulls last`);
    return rows.map(({ b, product, warehouse }) => ({
      id: b.id,
      product: { id: b.productId, name: product },
      warehouse: { id: b.warehouseId, name: warehouse },
      lot: b.lot,
      expiresOn: b.expiresOn,
      qty: Number(b.qty),
      daysLeft: b.expiresOn ? Math.round((Date.parse(b.expiresOn) - Date.parse(today)) / 86_400_000) : null,
    }));
  }

  async summary(user: AuthUser, businessId: string): Promise<InventorySummary> {
    await this.guard(user, businessId, 'inventory.view');
    const items = (await this.itemRows(businessId, {})).filter((i) => i.levels.length);
    const [expiring] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(stockBatches)
      .where(and(eq(stockBatches.businessId, businessId), gt(stockBatches.qty, 0), sql`${stockBatches.expiresOn} <= ${todayLocal()}::date + ${EXPIRY_WINDOW_DAYS}::int`));
    return {
      items: items.length,
      value: items.reduce((s, i) => s + i.value, 0),
      low: items.filter((i) => i.low).length,
      expiringSoon: Number(expiring?.n ?? 0),
      negative: items.filter((i) => i.qty < 0).length,
    };
  }

  // ── Retail (docs/RETAIL.md) ────────────────────────────────────────────────
  async retailSettings(user: AuthUser, businessId: string): Promise<RetailSettings> {
    await this.guard(user, businessId, 'inventory.view');
    return { scale: await this.scaleSettings(businessId) };
  }

  async scaleSettings(businessId: string, db: DbExecutor = this.db): Promise<RetailSettings['scale']> {
    const [row] = await db.select({ scale: retailSettings.scale }).from(retailSettings).where(eq(retailSettings.businessId, businessId));
    return row?.scale ?? DEFAULT_SCALE;
  }

  async saveRetailSettings(user: AuthUser, businessId: string, input: RetailSettingsInput): Promise<RetailSettings> {
    await this.guard(user, businessId, 'inventory.write');
    await this.db
      .insert(retailSettings)
      .values({ businessId, scale: input.scale })
      .onConflictDoUpdate({ target: retailSettings.businessId, set: { scale: input.scale, updatedAt: new Date() } });
    return { scale: input.scale };
  }

  /** Lots in stock grouped by how soon they expire, valued at moving-average cost. */
  async expiryReport(user: AuthUser, businessId: string): Promise<ExpiryReport> {
    await this.guard(user, businessId, 'inventory.view');
    const today = todayLocal();
    const rows = await this.db
      .select({ b: stockBatches, product: products.name, warehouse: warehouses.name, avgCost: inventoryItems.avgCost, genericName: inventoryItems.genericName })
      .from(stockBatches)
      .innerJoin(products, eq(products.id, stockBatches.productId))
      .innerJoin(warehouses, eq(warehouses.id, stockBatches.warehouseId))
      .leftJoin(inventoryItems, eq(inventoryItems.productId, stockBatches.productId))
      .where(and(eq(stockBatches.businessId, businessId), gt(stockBatches.qty, 0), isNull(products.deletedAt)))
      .orderBy(sql`${stockBatches.expiresOn} asc nulls last`, asc(products.name));
    const lots = rows.map(({ b, product, warehouse, avgCost, genericName }) => {
      const daysLeft = b.expiresOn ? daysUntil(b.expiresOn, today) : null;
      const qty = Number(b.qty);
      return {
        id: b.id,
        product: { id: b.productId, name: product },
        warehouse: { id: b.warehouseId, name: warehouse },
        lot: b.lot,
        expiresOn: b.expiresOn,
        qty,
        daysLeft,
        bucket: expiryBucket(daysLeft),
        value: Math.round(qty * Number(avgCost ?? 0)),
        genericName: genericName ?? null,
      };
    });
    const buckets = EXPIRY_BUCKETS.map((bucket) => {
      const mine = lots.filter((l) => l.bucket === bucket);
      return { bucket, lots: mine.length, qty: roundQty(mine.reduce((s, l) => s + l.qty, 0)), value: mine.reduce((s, l) => s + l.value, 0) };
    });
    return { today, buckets, lots };
  }
}
