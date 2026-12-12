import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CashBox,
  type CloseShiftInput,
  type ErpCurrency,
  localDate,
  type OpenShiftInput,
  type PosCatalog,
  type PosDaySummary,
  type PosPaymentMethod,
  type PosRegister,
  type PosRegisterInput,
  type PosSale,
  type PosSaleFlag,
  type PosSaleInput,
  posSaleSchema,
  type PosSalesQuery,
  type PosShift,
  type PosSyncInput,
  type PosSyncResult,
  posTotals,
  roundQty,
  toBase,
  toMinor,
  type UpdatePosRegisterInput,
} from '@dari/contracts';
import { and, desc, eq, gt, inArray, isNull, ne, type SQL, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  businesses,
  erpExchangeRates,
  erpJournalLines,
  erpParties,
  inventoryItems,
  posRegisters,
  posSaleLines,
  posSales,
  posShifts,
  productBarcodes,
  products,
  retailSettings,
  stockBatches,
  stockLevels,
  users,
  warehouses,
} from '../../infrastructure/database/schema';
import type { PosPaymentRow } from '../../infrastructure/database/schema/pos';
import { CatalogService } from '../catalog/catalog.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { type BusinessPermission, roleAllows } from '../directory/business-permissions';
import { PlansService } from '../directory/plans.service';
import { BooksService, ERP_TIME_ZONE, type PostLine, todayLocal } from '../erp/books.service';
import { InventoryService } from '../inventory/inventory.service';
import { StockService } from '../inventory/stock.service';
import { AuditService } from '../platform/audit.service';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';

type SaleRow = typeof posSales.$inferSelect;
type ShiftRow = typeof posShifts.$inferSelect;

const EMPTY_BOX: CashBox = { SYP: 0, USD: 0 };
const box = (input: { SYP: number; USD: number }): CashBox => ({ SYP: toMinor(input.SYP, 'SYP'), USD: toMinor(input.USD, 'USD') });
const net = sql<number>`coalesce(sum(${erpJournalLines.debit} - ${erpJournalLines.credit}), 0)`;

/** Net cash a sale put in the drawer per currency (returns take it out). */
function cashEffect(sale: Pick<SaleRow, 'kind' | 'payments' | 'change' | 'voidedAt'>): CashBox {
  if (sale.voidedAt) return { ...EMPTY_BOX };
  const sign = sale.kind === 'sale' ? 1 : -1;
  const cash = (c: ErpCurrency) => sale.payments.filter((p) => p.method === 'cash' && p.currency === c).reduce((s, p) => s + p.amount, 0);
  return { SYP: sign * (cash('SYP') - sale.change), USD: sign * cash('USD') };
}

/**
 * Point of sale (docs/MERCHANT_ERP.md §5). The cashier device sells offline and syncs;
 * every sale is stored once by its device UUID, moves stock (recipes consume their
 * ingredients) and posts one balanced entry: tills by currency, bank, the customer's
 * debt, discounts and sales, plus cost of goods against inventory. A sale is never
 * refused for negative stock or an exceeded debt limit — it is flagged for review.
 */
@Injectable()
export class PosService {
  private readonly log = new Logger(PosService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly books: BooksService,
    private readonly stock: StockService,
    private readonly inventory: InventoryService,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
  ) {}

  private async guard(user: AuthUser, businessId: string, permission: BusinessPermission): Promise<{ canManage: boolean }> {
    const role = await this.access.require(user, businessId, permission);
    await this.plans.assertService(businessId, 'pos');
    await this.books.open(businessId);
    await this.inventory.defaultWarehouse(businessId);
    return { canManage: role === 'admin' || roleAllows(role, 'pos.manage') };
  }

  // ── Registers ──────────────────────────────────────────────────────────────
  async registers(user: AuthUser, businessId: string): Promise<PosRegister[]> {
    await this.guard(user, businessId, 'pos.sell');
    return this.registerRows(businessId);
  }

  private async registerRows(businessId: string, ids?: string[]): Promise<PosRegister[]> {
    const rows = await this.db
      .select({ r: posRegisters, warehouse: warehouses.name })
      .from(posRegisters)
      .innerJoin(warehouses, eq(warehouses.id, posRegisters.warehouseId))
      .where(and(eq(posRegisters.businessId, businessId), ids ? inArray(posRegisters.id, ids) : undefined))
      .orderBy(posRegisters.createdAt);
    if (!rows.length) return [];
    const open = await this.db
      .select({ registerId: posShifts.registerId, id: posShifts.id, openedAt: posShifts.openedAt, cashier: users.name, phone: users.phone })
      .from(posShifts)
      .innerJoin(users, eq(users.id, posShifts.openedById))
      .where(and(inArray(posShifts.registerId, rows.map((r) => r.r.id)), eq(posShifts.status, 'open')));
    return rows.map(({ r, warehouse }) => {
      const shift = open.find((s) => s.registerId === r.id);
      return {
        id: r.id,
        name: r.name,
        warehouse: { id: r.warehouseId, name: warehouse },
        isActive: r.isActive,
        openShift: shift ? { id: shift.id, openedAt: shift.openedAt.toISOString(), cashier: shift.cashier ?? shift.phone } : null,
      };
    });
  }

  private async warehouseOf(businessId: string, id: string | undefined): Promise<string> {
    if (!id) return this.inventory.defaultWarehouse(businessId);
    const [w] = await this.db.select().from(warehouses).where(and(eq(warehouses.businessId, businessId), eq(warehouses.id, id)));
    if (!w || !w.isActive) throw new NotFoundError('المستودع');
    return w.id;
  }

  async createRegister(user: AuthUser, businessId: string, input: PosRegisterInput): Promise<PosRegister> {
    await this.guard(user, businessId, 'pos.manage');
    const warehouseId = await this.warehouseOf(businessId, input.warehouseId);
    const [row] = await this.db.insert(posRegisters).values({ businessId, name: input.name, warehouseId }).returning({ id: posRegisters.id });
    return (await this.registerRows(businessId, [row!.id]))[0]!;
  }

  async updateRegister(user: AuthUser, businessId: string, registerId: string, input: UpdatePosRegisterInput): Promise<PosRegister> {
    await this.guard(user, businessId, 'pos.manage');
    const warehouseId = input.warehouseId ? await this.warehouseOf(businessId, input.warehouseId) : undefined;
    const updated = await this.db
      .update(posRegisters)
      .set({ ...(input.name && { name: input.name }), ...(warehouseId && { warehouseId }), ...(input.isActive !== undefined && { isActive: input.isActive }) })
      .where(and(eq(posRegisters.businessId, businessId), eq(posRegisters.id, registerId)))
      .returning({ id: posRegisters.id });
    if (!updated.length) throw new NotFoundError('جهاز الكاشير');
    return (await this.registerRows(businessId, [registerId]))[0]!;
  }

  private async register(businessId: string, registerId: string, db: DbExecutor = this.db) {
    const [r] = await db.select().from(posRegisters).where(and(eq(posRegisters.businessId, businessId), eq(posRegisters.id, registerId)));
    if (!r) throw new NotFoundError('جهاز الكاشير');
    return r;
  }

  // ── Offline catalog ────────────────────────────────────────────────────────
  async catalogFor(user: AuthUser, businessId: string, registerId: string): Promise<PosCatalog> {
    const { canManage } = await this.guard(user, businessId, 'pos.sell');
    const register = (await this.registerRows(businessId, [registerId]))[0];
    if (!register) throw new NotFoundError('جهاز الكاشير');
    if (!register.isActive) throw new ConflictError('جهاز الكاشير موقوف', 'REGISTER_INACTIVE');
    const [business] = await this.db.select().from(businesses).where(eq(businesses.id, businessId));
    const [rate] = await this.db
      .select({ rate: erpExchangeRates.rate, date: erpExchangeRates.date })
      .from(erpExchangeRates)
      .where(and(eq(erpExchangeRates.businessId, businessId), eq(erpExchangeRates.currency, 'USD')))
      .orderBy(desc(erpExchangeRates.date))
      .limit(1);
    const items = await this.db
      .select({ p: products, i: inventoryItems, qty: stockLevels.qty })
      .from(products)
      .leftJoin(inventoryItems, eq(inventoryItems.productId, products.id))
      .leftJoin(stockLevels, and(eq(stockLevels.productId, products.id), eq(stockLevels.warehouseId, register.warehouse.id)))
      .where(
        and(
          eq(products.businessId, businessId),
          isNull(products.deletedAt),
          eq(products.isAvailable, true),
          // The till sells sizes, never the shirt that groups them.
          sql`not exists (select 1 from ${products} c where c.parent_id = ${products.id} and c.deleted_at is null)`,
        ),
      )
      .orderBy(products.section, products.sortOrder, products.name)
      .limit(5000);
    const codes = await this.db.select().from(productBarcodes).where(eq(productBarcodes.businessId, businessId));
    const today = todayLocal();
    // The lot the till will sell next (FEFO skips expired lots while good ones remain).
    const expiries = await this.db
      .select({
        productId: stockBatches.productId,
        next: sql<string | null>`coalesce(min(case when ${stockBatches.expiresOn} >= ${today}::date then ${stockBatches.expiresOn} end), min(${stockBatches.expiresOn}))::text`,
      })
      .from(stockBatches)
      .where(and(eq(stockBatches.businessId, businessId), eq(stockBatches.warehouseId, register.warehouse.id), gt(stockBatches.qty, 0)))
      .groupBy(stockBatches.productId);
    const [retail] = await this.db.select({ scale: retailSettings.scale }).from(retailSettings).where(eq(retailSettings.businessId, businessId));
    const customers = await this.db
      .select({ id: erpParties.id, name: erpParties.name, phone: erpParties.phone, creditLimit: erpParties.creditLimit, balance: net })
      .from(erpParties)
      .leftJoin(erpJournalLines, eq(erpJournalLines.partyId, erpParties.id))
      .where(and(eq(erpParties.businessId, businessId), eq(erpParties.isActive, true), ne(erpParties.kind, 'supplier')))
      .groupBy(erpParties.id)
      .orderBy(erpParties.name);
    return {
      business: { id: businessId, name: business!.name, phone: business!.phone, address: business!.address },
      register,
      rate: { USD: rate ? Number(rate.rate) : null, date: rate?.date ?? null },
      products: items.map(({ p, i, qty }) => ({
        id: p.id,
        name: p.name,
        section: p.section,
        price: p.price,
        priceUsd: i?.priceUsd ?? null,
        barcodes: codes.filter((c) => c.productId === p.id).map((c) => c.barcode),
        sku: i?.sku ?? null,
        unit: i?.unit ?? 'piece',
        soldByWeight: i?.soldByWeight ?? false,
        qty: qty === null ? null : Number(qty),
        imageUrl: p.imageUrl,
        plu: i?.plu ?? null,
        genericName: i?.genericName ?? null,
        rxOnly: i?.rxOnly ?? false,
        expiry: expiries.find((e) => e.productId === p.id)?.next ?? null,
      })),
      scale: retail?.scale.enabled ? retail.scale : null,
      customers: customers.map((c) => ({ ...c, balance: Number(c.balance) })),
      permissions: { returns: canManage, credit: true },
      generatedAt: new Date().toISOString(),
    };
  }

  // ── Shifts ─────────────────────────────────────────────────────────────────
  /** Idempotent on the device's shift id. */
  async openShift(user: AuthUser, businessId: string, input: OpenShiftInput): Promise<PosShift> {
    await this.guard(user, businessId, 'pos.sell');
    const [existing] = await this.db.select().from(posShifts).where(eq(posShifts.id, input.id));
    if (existing) {
      if (existing.businessId !== businessId) throw new ConflictError('معرّف الوردية مستخدم', 'SHIFT_ID_TAKEN');
      return this.shiftView(existing);
    }
    const register = await this.register(businessId, input.registerId);
    if (!register.isActive) throw new ConflictError('جهاز الكاشير موقوف', 'REGISTER_INACTIVE');
    try {
      const [row] = await this.db
        .insert(posShifts)
        .values({
          id: input.id,
          businessId,
          registerId: register.id,
          openedById: user.id,
          openedAt: input.openedAt ? new Date(input.openedAt) : new Date(),
          opening: box(input.opening),
        })
        .returning();
      return this.shiftView(row!);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const [open] = await this.db.select({ id: posShifts.id }).from(posShifts).where(and(eq(posShifts.registerId, register.id), eq(posShifts.status, 'open')));
      throw new ConflictError('على هذا الجهاز وردية مفتوحة — أغلقها أولاً', 'SHIFT_OPEN', { shiftId: open?.id });
    }
  }

  /** Counts the drawer, posts any shortage/overage per currency, and returns the Z report. */
  async closeShift(user: AuthUser, businessId: string, shiftId: string, input: CloseShiftInput): Promise<PosShift> {
    const { canManage } = await this.guard(user, businessId, 'pos.sell');
    const row = await this.db.transaction(async (tx) => {
      const [shift] = await tx.select().from(posShifts).where(and(eq(posShifts.businessId, businessId), eq(posShifts.id, shiftId))).for('update');
      if (!shift) throw new NotFoundError('الوردية');
      if (shift.status === 'closed') return shift; // the device retried
      if (shift.openedById !== user.id && !canManage) throw new ForbiddenError('إغلاق وردية زميل يحتاج صلاحية المدير');

      const expected = await this.expectedCash(tx, shift);
      const counted = box(input.counted);
      const closedAt = input.closedAt ? new Date(input.closedAt) : new Date();
      const date = localDate(closedAt, ERP_TIME_ZONE);
      const lines: PostLine[] = [];
      const overShort = await this.books.systemAccount(businessId, 'cash_over_short', tx);
      for (const currency of ['SYP', 'USD'] as const) {
        const diff = counted[currency] - expected[currency];
        if (!diff) continue;
        const rate = currency === 'SYP' ? 1 : await this.shiftRate(tx, shift, date);
        const base = Math.abs(toBase(diff, currency, rate));
        if (!base) continue;
        const till = await this.books.cashAccount(businessId, currency, tx);
        const money = { currency, rate, amountCurrency: Math.abs(diff) };
        lines.push(
          { accountId: till.id, debit: diff > 0 ? base : 0, credit: diff > 0 ? 0 : base, ...money },
          { accountId: overShort.id, debit: diff > 0 ? 0 : base, credit: diff > 0 ? base : 0, ...money },
        );
      }
      const register = await this.register(businessId, shift.registerId, tx);
      const entry = lines.length
        ? await this.books.post({ businessId, date, memo: `فرق صندوق وردية ${register.name}`, source: 'pos_shift', sourceId: shift.id, createdById: user.id, lines }, tx)
        : null;
      const [closed] = await tx
        .update(posShifts)
        .set({ status: 'closed', closedById: user.id, closedAt, expected, counted, entryId: entry?.id ?? null, note: input.note ?? null })
        .where(eq(posShifts.id, shift.id))
        .returning();
      return closed!;
    });
    return this.shiftView(row);
  }

  /** The USD rate for valuing a drawer difference: the day rate, else the shift's last sale rate. */
  private async shiftRate(tx: DbExecutor, shift: ShiftRow, date: string): Promise<number> {
    const day = await this.books.rate(shift.businessId, 'USD', date, tx).catch(() => null);
    if (day) return day;
    const [last] = await tx
      .select({ rate: posSales.rate })
      .from(posSales)
      .where(and(eq(posSales.shiftId, shift.id), sql`${posSales.rate} is not null`))
      .orderBy(desc(posSales.soldAt))
      .limit(1);
    if (last?.rate) return Number(last.rate);
    throw new ConflictError('ضع سعر صرف الدولار لهذا اليوم أولاً', 'RATE_MISSING');
  }

  private async expectedCash(db: DbExecutor, shift: ShiftRow): Promise<CashBox> {
    const sales = await db.select({ kind: posSales.kind, payments: posSales.payments, change: posSales.change, voidedAt: posSales.voidedAt }).from(posSales).where(eq(posSales.shiftId, shift.id));
    return sales.reduce<CashBox>(
      (acc, s) => {
        const e = cashEffect(s);
        return { SYP: acc.SYP + e.SYP, USD: acc.USD + e.USD };
      },
      { ...shift.opening },
    );
  }

  async shifts(user: AuthUser, businessId: string, registerId?: string): Promise<PosShift[]> {
    await this.guard(user, businessId, 'pos.sell');
    const rows = await this.db
      .select()
      .from(posShifts)
      .where(and(eq(posShifts.businessId, businessId), registerId ? eq(posShifts.registerId, registerId) : undefined))
      .orderBy(desc(posShifts.openedAt))
      .limit(60);
    return Promise.all(rows.map((r) => this.shiftView(r)));
  }

  async shift(user: AuthUser, businessId: string, shiftId: string): Promise<PosShift> {
    await this.guard(user, businessId, 'pos.sell');
    const [row] = await this.db.select().from(posShifts).where(and(eq(posShifts.businessId, businessId), eq(posShifts.id, shiftId)));
    if (!row) throw new NotFoundError('الوردية');
    return this.shiftView(row);
  }

  private async shiftView(s: ShiftRow): Promise<PosShift> {
    const [register] = await this.db.select({ name: posRegisters.name }).from(posRegisters).where(eq(posRegisters.id, s.registerId));
    const people = await this.db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [s.openedById, ...(s.closedById ? [s.closedById] : [])]));
    const person = (id: string) => ({ id, name: people.find((p) => p.id === id)?.name ?? null });
    const sales = await this.db
      .select({ kind: posSales.kind, total: posSales.total, payments: posSales.payments, change: posSales.change, voidedAt: posSales.voidedAt })
      .from(posSales)
      .where(eq(posSales.shiftId, s.id));
    const live = sales.filter((x) => !x.voidedAt);
    const byMethod = new Map<string, { method: PosPaymentMethod; currency: ErpCurrency; amount: number }>();
    for (const sale of live) {
      const sign = sale.kind === 'sale' ? 1 : -1;
      for (const p of sale.payments) {
        const key = `${p.method}:${p.currency}`;
        const cur = byMethod.get(key) ?? { method: p.method, currency: p.currency, amount: 0 };
        cur.amount += sign * (p.method === 'cash' && p.currency === 'SYP' && sale.kind === 'sale' ? p.amount - sale.change : p.amount);
        byMethod.set(key, cur);
      }
    }
    const salesTotal = live.filter((x) => x.kind === 'sale').reduce((a, x) => a + x.total, 0);
    const returnsTotal = live.filter((x) => x.kind === 'return').reduce((a, x) => a + x.total, 0);
    const expected = s.expected ?? (await this.expectedCash(this.db, s));
    return {
      id: s.id,
      register: { id: s.registerId, name: register?.name ?? '' },
      status: s.status,
      openedAt: s.openedAt.toISOString(),
      openedBy: person(s.openedById),
      closedAt: s.closedAt?.toISOString() ?? null,
      closedBy: s.closedById ? person(s.closedById) : null,
      opening: s.opening,
      expected,
      counted: s.counted,
      difference: s.counted ? { SYP: s.counted.SYP - expected.SYP, USD: s.counted.USD - expected.USD } : null,
      sales: salesTotal,
      returns: returnsTotal,
      netSales: salesTotal - returnsTotal,
      byMethod: [...byMethod.values()],
      note: s.note,
    };
  }

  // ── Sales ──────────────────────────────────────────────────────────────────
  /**
   * Accepts a batch from the device's queue. Each sale commits on its own, so one bad
   * sale never blocks the rest; the device keeps failed ones and retries or shows them.
   */
  async sync(user: AuthUser, businessId: string, input: PosSyncInput): Promise<PosSyncResult[]> {
    const { canManage } = await this.guard(user, businessId, 'pos.sell');
    const results: PosSyncResult[] = [];
    for (const raw of input.sales) {
      const id = typeof raw === 'object' && raw && 'id' in raw ? String((raw as { id: unknown }).id) : '';
      const parsed = posSaleSchema.safeParse(raw);
      if (!parsed.success) {
        results.push({ id, status: 'failed', error: { code: 'VALIDATION_FAILED', message: parsed.error.issues[0]?.message ?? 'بيانات غير صالحة' } });
        continue;
      }
      try {
        results.push(await this.record(user, businessId, parsed.data, canManage));
      } catch (err) {
        if (err instanceof AppError) {
          results.push({ id, status: 'failed', error: { code: err.code, message: err.message } });
        } else {
          this.log.error({ err, saleId: id }, 'pos sale sync failed');
          results.push({ id, status: 'failed', error: { code: 'INTERNAL', message: 'تعذّر حفظ الفاتورة — ستُعاد المحاولة' } });
        }
      }
    }
    if (results.some((r) => r.status === 'created')) await this.catalog.invalidateMenu(businessId);
    return results;
  }

  /** One sale from the cashier (online mode posts here directly). */
  async createSale(user: AuthUser, businessId: string, input: PosSaleInput): Promise<PosSale> {
    const { canManage } = await this.guard(user, businessId, 'pos.sell');
    const result = await this.record(user, businessId, input, canManage);
    if (result.status === 'created') await this.catalog.invalidateMenu(businessId);
    return (await this.saleRows(businessId, [input.id]))[0]!;
  }

  private async record(user: AuthUser, businessId: string, s: PosSaleInput, canManage: boolean): Promise<PosSyncResult> {
    if (s.kind === 'return' && !canManage) throw new ForbiddenError('المرتجع يحتاج صلاحية المدير');
    return this.db.transaction(async (tx) => {
      const [dup] = await tx.select({ businessId: posSales.businessId, number: posSales.number, flags: posSales.flags }).from(posSales).where(eq(posSales.id, s.id));
      if (dup) {
        if (dup.businessId !== businessId) throw new ConflictError('معرّف الفاتورة مستخدم', 'SALE_ID_TAKEN');
        return { id: s.id, status: 'duplicate' as const, number: dup.number, flags: dup.flags };
      }
      const [shift] = await tx.select().from(posShifts).where(and(eq(posShifts.businessId, businessId), eq(posShifts.id, s.shiftId))).for('update');
      if (!shift) throw new NotFoundError('الوردية');
      if (shift.registerId !== s.registerId) throw new ValidationError('الوردية لا تتبع هذا الجهاز');
      const register = await this.register(businessId, s.registerId, tx);

      const flags = new Set<PosSaleFlag>();
      if (shift.status === 'closed') flags.add('late_after_close');
      const soldAt = new Date(s.soldAt);
      const date = localDate(soldAt, ERP_TIME_ZONE);

      const ids = [...new Set(s.lines.map((l) => l.productId))];
      const catalog = await tx.select({ id: products.id, name: products.name, price: products.price }).from(products).where(and(eq(products.businessId, businessId), inArray(products.id, ids)));
      if (catalog.length !== ids.length) throw new NotFoundError('الصنف');
      const byId = new Map(catalog.map((p) => [p.id, p]));

      const lines = s.lines.map((l) => {
        const gross = Math.round(l.unitPrice * l.qty);
        if (l.discount > gross) throw new ValidationError(`خصم «${byId.get(l.productId)!.name}» أكبر من قيمته`);
        return { ...l, qty: roundQty(l.qty), name: byId.get(l.productId)!.name, gross, total: gross - l.discount };
      });
      const { subtotal, discount, total } = posTotals(lines, s.discount);
      if (total < 0) throw new ValidationError('الخصم أكبر من قيمة الفاتورة');

      // Returns: against a live sale, at most what is left of it.
      let original: SaleRow | null = null;
      const originalCost = new Map<string, number>();
      if (s.kind === 'return') {
        [original = null] = await tx.select().from(posSales).where(and(eq(posSales.businessId, businessId), eq(posSales.id, s.returnOfId!))).for('update');
        if (!original || original.kind !== 'sale') throw new NotFoundError('الفاتورة الأصلية');
        if (original.voidedAt) throw new ConflictError('الفاتورة الأصلية ملغاة', 'SALE_VOID');
        const sold = await tx.select().from(posSaleLines).where(eq(posSaleLines.saleId, original.id));
        const earlier = await tx
          .select({ productId: posSaleLines.productId, qty: posSaleLines.qty, total: posSales.total, saleId: posSales.id })
          .from(posSaleLines)
          .innerJoin(posSales, eq(posSales.id, posSaleLines.saleId))
          .where(and(eq(posSales.returnOfId, original.id), isNull(posSales.voidedAt)));
        for (const l of lines) {
          const soldQty = sold.filter((x) => x.productId === l.productId).reduce((a, x) => a + Number(x.qty), 0);
          const back = earlier.filter((x) => x.productId === l.productId).reduce((a, x) => a + Number(x.qty), 0);
          if (roundQty(back + l.qty) > soldQty) throw new ValidationError(`الكمية المرتجعة من «${l.name}» أكبر من المباعة`);
          originalCost.set(l.productId, Number(sold.find((x) => x.productId === l.productId)?.unitCost ?? 0));
        }
        const refunded = [...new Map(earlier.map((e) => [e.saleId, e.total])).values()].reduce((a, t) => a + t, 0);
        if (refunded + total > original.total) throw new ValidationError('قيمة المرتجع أكبر من المتبقي من الفاتورة');
        if (s.payments.some((p) => p.currency !== 'SYP')) throw new ValidationError('يُعاد المبلغ بالليرة');
      }

      const partyId = s.partyId ?? original?.partyId ?? null;
      const party = partyId ? (await tx.select().from(erpParties).where(and(eq(erpParties.businessId, businessId), eq(erpParties.id, partyId))))[0] : null;
      if (partyId && !party) throw new NotFoundError('الزبون');
      if (party?.kind === 'supplier') throw new ValidationError(`«${party.name}» مسجّل كمورد وليس زبوناً`);

      const usesUsd = s.payments.some((p) => p.currency === 'USD');
      const rate = usesUsd ? (s.rate ?? (await this.books.rate(businessId, 'USD', date, tx))) : (s.rate ?? null);
      const payments: PosPaymentRow[] = // No tender given: paid in lira cash — unless a customer is named on a sale, then it is on account.
      (s.payments.length || (s.kind === 'sale' && party) ? s.payments : [{ method: 'cash' as const, currency: 'SYP' as const, amount: total }])
        .map((p) => ({ method: p.method, currency: p.currency, amount: toMinor(p.amount, p.currency) }))
        .filter((p) => p.amount > 0);
      const baseOf = (p: PosPaymentRow) => toBase(p.amount, p.currency, rate ?? 1);
      const paid = payments.reduce((a, p) => a + baseOf(p), 0);

      let change = 0;
      if (s.kind === 'sale') {
        const shortfall = total - paid;
        if (shortfall > 0) {
          // Whatever was not paid goes on the customer's account, if we know the customer.
          if (!party) throw new ValidationError('المدفوع أقل من الإجمالي — اختر الزبون للبيع على الحساب');
          payments.push({ method: 'credit', currency: 'SYP', amount: shortfall });
        }
        change = Math.max(0, paid - total);
        const cashBase = payments.filter((p) => p.method === 'cash').reduce((a, p) => a + baseOf(p), 0);
        if (change > cashBase) throw new ValidationError('الباقي أكبر من المدفوع نقداً');
        const credit = payments.filter((p) => p.method === 'credit').reduce((a, p) => a + p.amount, 0);
        if (credit && party?.creditLimit != null) {
          const [owed] = await tx.select({ net }).from(erpJournalLines).where(and(eq(erpJournalLines.businessId, businessId), eq(erpJournalLines.partyId, party.id)));
          if (Number(owed?.net ?? 0) + credit > party.creditLimit) flags.add('over_credit_limit');
        }
        if (lines.some((l) => l.unitPrice !== byId.get(l.productId)!.price)) flags.add('price_changed');
      } else if (paid !== total) {
        throw new ValidationError('المبلغ المُعاد لا يساوي قيمة المرتجع');
      }

      // Stock first: it gives the cost of goods for the entry.
      const moved = await this.stock.sell(tx, {
        businessId,
        warehouseId: register.warehouseId,
        date,
        direction: s.kind === 'sale' ? 1 : -1,
        lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: originalCost.get(l.productId) })),
        docType: 'pos_sale',
        docId: s.id,
        createdById: user.id,
      });
      if (moved.negative) flags.add('negative_stock');
      if (moved.expired) flags.add('expired_lot');

      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`pos:${businessId}`}, 0))`);
      const [{ next } = { next: 1 }] = await tx
        .select({ next: sql<number>`coalesce(max(${posSales.number}), 0) + 1` })
        .from(posSales)
        .where(eq(posSales.businessId, businessId));
      const number = Number(next);

      const entry = await this.books.post(
        {
          businessId,
          date,
          memo: `${s.kind === 'sale' ? 'فاتورة بيع' : 'مرتجع بيع'} رقم ${number} — ${register.name}${party ? ` — ${party.name}` : ''}`,
          source: 'sale',
          sourceId: s.id,
          createdById: user.id,
          lines: await this.saleLines(tx, businessId, { kind: s.kind, subtotal, discount, payments, change, rate, partyId: party?.id ?? null, cost: moved.cost }),
        },
        tx,
      );

      await tx.insert(posSales).values({
        id: s.id,
        businessId,
        number,
        kind: s.kind,
        registerId: register.id,
        shiftId: shift.id,
        returnOfId: original?.id ?? null,
        receiptNo: s.receiptNo ?? null,
        soldAt,
        date,
        cashierId: user.id,
        partyId: party?.id ?? null,
        rate,
        subtotal,
        discount,
        total,
        payments,
        change,
        cost: moved.cost,
        flags: [...flags],
        note: s.note ?? null,
        entryId: entry.id,
      });
      await tx.insert(posSaleLines).values(
        lines.map((l, i) => ({ saleId: s.id, productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, total: l.total, unitCost: moved.unitCosts[i] ?? 0 })),
      );
      return { id: s.id, status: 'created' as const, number, flags: [...flags] };
    });
  }

  /**
   * The sale's entry. Sale: Dr tills/bank/customer, Dr discounts, Cr sales; Dr COGS, Cr inventory.
   * A return mirrors it through «مرتجعات المبيعات». Change is paid from the lira till.
   */
  private async saleLines(
    tx: DbExecutor,
    businessId: string,
    d: { kind: 'sale' | 'return'; subtotal: number; discount: number; payments: PosPaymentRow[]; change: number; rate: number | null; partyId: string | null; cost: number },
  ): Promise<PostLine[]> {
    const sys = (key: Parameters<BooksService['systemAccount']>[1]) => this.books.systemAccount(businessId, key, tx);
    const into = d.kind === 'sale';
    const lines: PostLine[] = [];
    const side = (accountId: string, amount: number, extra: Partial<PostLine> = {}, debitWhenSale = true) => {
      if (!amount) return;
      const debit = debitWhenSale === into ? amount > 0 : amount < 0;
      const abs = Math.abs(amount);
      lines.push({ accountId, debit: debit ? abs : 0, credit: debit ? 0 : abs, ...extra });
    };

    let sypCash = -d.change;
    for (const p of d.payments) {
      if (p.method === 'cash' && p.currency === 'SYP') sypCash += p.amount;
      else if (p.method === 'cash') {
        const usd = await this.books.cashAccount(businessId, 'USD', tx);
        side(usd.id, toBase(p.amount, 'USD', d.rate!), { currency: 'USD', amountCurrency: p.amount, rate: d.rate! });
      } else if (p.method === 'bank') side((await sys('bank')).id, p.amount);
      else side((await sys('receivable')).id, p.amount, { partyId: d.partyId });
    }
    side((await this.books.cashAccount(businessId, 'SYP', tx)).id, sypCash);
    side((await sys('discounts')).id, d.discount);
    side((await sys(into ? 'sales' : 'sales_returns')).id, d.subtotal, {}, false);
    if (d.cost) {
      side((await sys('cogs')).id, d.cost);
      side((await sys('inventory')).id, d.cost, {}, false);
    }
    return lines;
  }

  /** Cancels a sale or return entirely: reverses its entry and every stock movement. */
  async voidSale(user: AuthUser, businessId: string, saleId: string, reason?: string): Promise<PosSale> {
    await this.guard(user, businessId, 'pos.manage');
    await this.db.transaction(async (tx) => {
      const [sale] = await tx.select().from(posSales).where(and(eq(posSales.businessId, businessId), eq(posSales.id, saleId))).for('update');
      if (!sale) throw new NotFoundError('الفاتورة');
      if (sale.voidedAt) throw new ConflictError('الفاتورة ملغاة مسبقاً', 'ALREADY_VOID');
      if (sale.kind === 'sale') {
        const [ret] = await tx.select({ id: posSales.id }).from(posSales).where(and(eq(posSales.returnOfId, sale.id), isNull(posSales.voidedAt))).limit(1);
        if (ret) throw new ConflictError('على الفاتورة مرتجعات — ألغِها أولاً', 'HAS_RETURNS');
      }
      const today = todayLocal();
      const date = sale.date > today ? sale.date : today;
      await this.books.reverse(businessId, sale.entryId, user.id, `إلغاء ${sale.kind === 'sale' ? 'فاتورة' : 'مرتجع'} رقم ${sale.number}`, tx, date);
      await this.stock.reverseDoc(tx, { businessId, docType: 'pos_sale', docId: sale.id, date, createdById: user.id, note: `إلغاء فاتورة ${sale.number}` });
      await tx.update(posSales).set({ voidedAt: sql`now()` }).where(eq(posSales.id, sale.id));
      await this.audit.record(tx, { actorId: user.id, action: 'pos.sale.void', entityType: 'pos_sale', entityId: sale.id, businessId, changes: { reason: reason ?? null } });
    });
    await this.catalog.invalidateMenu(businessId);
    return (await this.saleRows(businessId, [saleId]))[0]!;
  }

  async sales(user: AuthUser, businessId: string, q: PosSalesQuery): Promise<PosSale[]> {
    await this.guard(user, businessId, 'pos.sell');
    const where: SQL[] = [eq(posSales.businessId, businessId)];
    if (q.shiftId) where.push(eq(posSales.shiftId, q.shiftId));
    if (q.registerId) where.push(eq(posSales.registerId, q.registerId));
    if (q.date) where.push(eq(posSales.date, q.date));
    if (q.flagged) where.push(sql`jsonb_array_length(${posSales.flags}) > 0`);
    const ids = await this.db.select({ id: posSales.id }).from(posSales).where(and(...where)).orderBy(desc(posSales.number)).limit(q.limit);
    return this.saleRows(businessId, ids.map((r) => r.id));
  }

  async sale(user: AuthUser, businessId: string, saleId: string): Promise<PosSale> {
    await this.guard(user, businessId, 'pos.sell');
    const [row] = await this.saleRows(businessId, [saleId]);
    if (!row) throw new NotFoundError('الفاتورة');
    return row;
  }

  private async saleRows(businessId: string, ids: string[]): Promise<PosSale[]> {
    if (!ids.length) return [];
    const rows = await this.db
      .select({ s: posSales, register: posRegisters.name, cashier: users.name, party: erpParties.name })
      .from(posSales)
      .innerJoin(posRegisters, eq(posRegisters.id, posSales.registerId))
      .innerJoin(users, eq(users.id, posSales.cashierId))
      .leftJoin(erpParties, eq(erpParties.id, posSales.partyId))
      .where(and(eq(posSales.businessId, businessId), inArray(posSales.id, ids)))
      .orderBy(desc(posSales.number));
    const lines = await this.db.select().from(posSaleLines).where(inArray(posSaleLines.saleId, ids));
    const originals = rows.map((r) => r.s.returnOfId).filter((x): x is string => !!x);
    const numbers = originals.length ? await this.db.select({ id: posSales.id, number: posSales.number }).from(posSales).where(inArray(posSales.id, originals)) : [];
    return rows.map(({ s, register, cashier, party }) => ({
      id: s.id,
      number: s.number,
      kind: s.kind,
      receiptNo: s.receiptNo,
      register: { id: s.registerId, name: register },
      shiftId: s.shiftId,
      returnOf: s.returnOfId ? { id: s.returnOfId, number: numbers.find((n) => n.id === s.returnOfId)?.number ?? 0 } : null,
      soldAt: s.soldAt.toISOString(),
      date: s.date,
      cashier: { id: s.cashierId, name: cashier },
      party: s.partyId ? { id: s.partyId, name: party ?? '' } : null,
      rate: s.rate === null ? null : Number(s.rate),
      subtotal: s.subtotal,
      discount: s.discount,
      total: s.total,
      payments: s.payments,
      change: s.change,
      cost: s.cost,
      flags: s.flags,
      note: s.note,
      voidedAt: s.voidedAt?.toISOString() ?? null,
      lines: lines
        .filter((l) => l.saleId === s.id)
        .map((l) => ({ product: { id: l.productId, name: l.name }, qty: Number(l.qty), unitPrice: l.unitPrice, discount: l.discount, total: l.total, unitCost: Number(l.unitCost) })),
    }));
  }

  /** Daily figures for the owner: net sales, gross profit, tender mix, best sellers. */
  async summary(user: AuthUser, businessId: string, date = todayLocal()): Promise<PosDaySummary> {
    await this.guard(user, businessId, 'pos.manage');
    const rows = await this.db
      .select()
      .from(posSales)
      .where(and(eq(posSales.businessId, businessId), eq(posSales.date, date), isNull(posSales.voidedAt)));
    const sum = (kind: 'sale' | 'return', pick: (r: SaleRow) => number) => rows.filter((r) => r.kind === kind).reduce((a, r) => a + pick(r), 0);
    const sales = sum('sale', (r) => r.total);
    const returns = sum('return', (r) => r.total);
    const cost = sum('sale', (r) => r.cost) - sum('return', (r) => r.cost);
    const byMethod = new Map<string, { method: PosPaymentMethod; currency: ErpCurrency; amount: number }>();
    for (const r of rows) {
      const sign = r.kind === 'sale' ? 1 : -1;
      for (const p of r.payments) {
        const key = `${p.method}:${p.currency}`;
        const cur = byMethod.get(key) ?? { method: p.method, currency: p.currency, amount: 0 };
        cur.amount += sign * (p.method === 'cash' && p.currency === 'SYP' ? p.amount - (r.kind === 'sale' ? r.change : 0) : p.amount);
        byMethod.set(key, cur);
      }
    }
    const top = rows.length
      ? await this.db
          .select({
            productId: posSaleLines.productId,
            name: sql<string>`max(${posSaleLines.name})`,
            qty: sql<number>`sum(case when ${posSales.kind} = 'sale' then ${posSaleLines.qty} else -${posSaleLines.qty} end)`,
            total: sql<number>`sum(case when ${posSales.kind} = 'sale' then ${posSaleLines.total} else -${posSaleLines.total} end)`,
          })
          .from(posSaleLines)
          .innerJoin(posSales, eq(posSales.id, posSaleLines.saleId))
          .where(inArray(posSales.id, rows.map((r) => r.id)))
          .groupBy(posSaleLines.productId)
          .orderBy(desc(sql`4`))
          .limit(10)
      : [];
    return {
      date,
      sales,
      returns,
      netSales: sales - returns,
      discounts: sum('sale', (r) => r.discount) - sum('return', (r) => r.discount),
      cost,
      grossProfit: sales - returns - cost,
      invoices: rows.filter((r) => r.kind === 'sale').length,
      byMethod: [...byMethod.values()],
      topItems: top.map((t) => ({ productId: t.productId, name: t.name, qty: Number(t.qty), total: Number(t.total) })),
      flagged: rows.filter((r) => r.flags.length).length,
    };
  }
}
