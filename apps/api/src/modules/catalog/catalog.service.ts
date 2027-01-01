import { Inject, Injectable } from '@nestjs/common';
import type { CreateProductInput, GenerateVariantsInput, Product, ProductVariant, UpdateProductInput } from '@dari/contracts';
import { createProductSchema, generateVariantsSchema, internalBarcode, INTERNAL_PREFIX, sameVariant, updateProductSchema, variantMatrix, variantName } from '@dari/contracts';
import { and, asc, desc, eq, gte, isNull, like, notInArray, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, DB_READ, type Database } from '../../infrastructure/database/database.module';
import { inventoryItems, orderItems, orders, productBarcodes, products } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { BusinessesService } from '../directory/businesses.service';
import { PlansService } from '../directory/plans.service';
import { buildSearchText } from '../directory/search-text';

type ProductRow = typeof products.$inferSelect;
const MENU_TTL = 60;
/** «الأكثر طلباً»: the top sellers of the last 30 days (plus merchant-pinned items). */
const POPULAR_COUNT = 3;
const POPULAR_WINDOW_DAYS = 30;
const OFFER_RULE = 'السعر قبل الخصم يجب أن يكون أعلى من السعر الحالي';

/** Merchant catalog: products, menus, services with prices (blueprint §7.1). */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(DB_READ) private readonly read: Database,
    private readonly access: BusinessAccessService,
    private readonly businesses: BusinessesService,
    private readonly cache: CacheService,
    private readonly plans: PlansService,
  ) {}

  /** Public menu of an active business, cached and invalidated on every write. */
  async listPublic(businessId: string): Promise<Product[]> {
    await this.businesses.getActiveById(businessId);
    return this.cache.getOrSet(this.menuKey(businessId), MENU_TTL, async () => {
      const rows = await this.read
        .select()
        .from(products)
        .where(and(eq(products.businessId, businessId), isNull(products.deletedAt)))
        .orderBy(asc(products.section), asc(products.sortOrder), asc(products.name));
      const popular = await this.topSellers(businessId);
      const parents = new Set(rows.map((r) => r.parentId).filter(Boolean));
      // Only what can be bought: a parent shows its available sizes, and vanishes when none is left.
      return nestVariants(rows.filter((r) => r.isAvailable), popular).filter((p) => !p.parentId && (parents.has(p.id) ? p.variants.length > 0 : true));
    });
  }

  /** Product ids ordered the most recently (by quantity, excluding cancelled orders). */
  private async topSellers(businessId: string): Promise<Set<string>> {
    const since = new Date(Date.now() - POPULAR_WINDOW_DAYS * 86_400_000);
    const rows = await this.read
      .select({ productId: orderItems.productId, qty: sql<number>`sum(${orderItems.quantity})`.mapWith(Number) })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orders.businessId, businessId), gte(orders.createdAt, since), notInArray(orders.status, ['cancelled', 'rejected'])))
      .groupBy(orderItems.productId)
      .orderBy(desc(sql`sum(${orderItems.quantity})`))
      .limit(POPULAR_COUNT);
    return new Set(rows.filter((r) => r.qty >= 2).map((r) => r.productId));
  }

  async listForMerchant(user: AuthUser, businessId: string): Promise<Product[]> {
    await this.access.require(user, businessId, 'orders.view');
    const rows = await this.db
      .select()
      .from(products)
      .where(and(eq(products.businessId, businessId), isNull(products.deletedAt)))
      .orderBy(asc(products.section), asc(products.sortOrder), asc(products.name));
    const codes = rows.some((r) => r.parentId)
      ? await this.db.select({ productId: productBarcodes.productId, barcode: productBarcodes.barcode }).from(productBarcodes).where(eq(productBarcodes.businessId, businessId))
      : [];
    const codeOf = new Map(codes.map((c) => [c.productId, c.barcode]));
    return nestVariants(rows)
      .filter((p) => !p.parentId)
      .map((p) => (p.variants.length ? { ...p, variants: p.variants.map((v) => ({ ...v, barcode: codeOf.get(v.id) ?? null })) } : p));
  }

  /**
   * Size × colour children (docs/RETAIL.md §3): creates the pairs that do not exist yet,
   * each a product of its own (stock, barcode, price) named «القميص · أحمر / M».
   * Existing children are left untouched, so the merchant can add a size later.
   */
  async generateVariants(user: AuthUser, businessId: string, productId: string, input: GenerateVariantsInput): Promise<Product> {
    await this.access.require(user, businessId, 'catalog.write');
    const data = generateVariantsSchema.parse(input);
    const parent = await this.findOwned(businessId, productId);
    if (parent.parentId) throw new ValidationError('لا يمكن إضافة مقاسات لخيار فرعي — أضفها للمنتج الأصلي');
    if (parent.options.length) throw new ValidationError('أزل خيارات الإضافة من المنتج قبل تقسيمه لمقاسات وألوان');

    await this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ variant: products.variant })
        .from(products)
        .where(and(eq(products.parentId, parent.id), isNull(products.deletedAt)));
      const fresh = variantMatrix(data.sizes, data.colors).filter((v) => !existing.some((e) => e.variant && sameVariant(e.variant, v)));
      if (!fresh.length) return;
      const children = await tx
        .insert(products)
        .values(
          fresh.map((v, i) => ({
            businessId,
            parentId: parent.id,
            variant: v,
            name: variantName(parent.name, v),
            description: parent.description,
            section: parent.section,
            price: data.price ?? parent.price,
            compareAt: data.price === undefined ? parent.compareAt : null,
            imageUrl: parent.imageUrl,
            sortOrder: existing.length + i,
            searchText: buildSearchText(parent.name, parent.section, [v.color, v.size].filter(Boolean).join(' ')),
          })),
        )
        .returning({ id: products.id });

      // Stock settings follow the parent's, so a tracked shirt gives tracked sizes.
      const [item] = await tx.select().from(inventoryItems).where(eq(inventoryItems.productId, parent.id));
      if (item) {
        await tx.insert(inventoryItems).values(
          children.map((c) => ({ productId: c.id, businessId, unit: item.unit, soldByWeight: item.soldByWeight, priceUsd: item.priceUsd, reorderLevel: item.reorderLevel, trackBatches: item.trackBatches })),
        );
      }
      if (data.barcodes) {
        // In-store EAN-13 (prefix 20), continuing after the highest one already printed.
        const [{ last }] = (await tx
          .select({ last: sql<string | null>`max(${productBarcodes.barcode})` })
          .from(productBarcodes)
          .where(and(eq(productBarcodes.businessId, businessId), like(productBarcodes.barcode, `${INTERNAL_PREFIX}__________%`)))) as [{ last: string | null }];
        const start = last ? Number(last.slice(2, 12)) + 1 : 1;
        await tx.insert(productBarcodes).values(children.map((c, i) => ({ businessId, productId: c.id, barcode: internalBarcode(start + i) })));
      }
    });
    await this.cache.invalidate(this.menuKey(businessId));
    const rows = await this.db
      .select()
      .from(products)
      .where(and(eq(products.businessId, businessId), isNull(products.deletedAt), sql`(${products.id} = ${parent.id} or ${products.parentId} = ${parent.id})`))
      .orderBy(asc(products.sortOrder));
    return nestVariants(rows).find((p) => p.id === parent.id)!;
  }

  async create(user: AuthUser, businessId: string, input: CreateProductInput): Promise<Product> {
    await this.access.require(user, businessId, 'catalog.write');
    await this.plans.assertCapacity(businessId, 'maxProducts');
    const data = createProductSchema.parse(input);
    if (data.compareAt !== null && data.compareAt <= data.price) throw new ValidationError(OFFER_RULE);
    const [row] = await this.db
      .insert(products)
      .values({ ...data, businessId, searchText: buildSearchText(data.name, data.section, data.description) })
      .returning();
    await this.cache.invalidate(this.menuKey(businessId));
    return toProduct(row!);
  }

  /**
   * Bulk import (blueprint §8.3 import assistant, catalog side): validates every
   * row, reports row-level errors, and inserts all valid rows in one statement.
   */
  async importMany(user: AuthUser, businessId: string, rows: unknown[]): Promise<{ created: number; errors: { row: number; message: string }[] }> {
    await this.access.require(user, businessId, 'catalog.write');
    await this.plans.assertService(businessId, 'catalog_import');
    const valid: ReturnType<typeof createProductSchema.parse>[] = [];
    const errors: { row: number; message: string }[] = [];
    rows.forEach((raw, index) => {
      const parsed = createProductSchema.safeParse(raw);
      if (parsed.success && parsed.data.compareAt !== null && parsed.data.compareAt <= parsed.data.price) errors.push({ row: index + 1, message: OFFER_RULE });
      else if (parsed.success) valid.push(parsed.data);
      else errors.push({ row: index + 1, message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('، ') });
    });
    if (!valid.length) return { created: 0, errors };

    const limits = await this.plans.limitsFor(businessId);
    const [{ n }] = (await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(products)
      .where(and(eq(products.businessId, businessId), isNull(products.deletedAt), isNull(products.parentId)))) as [{ n: number }];
    if (n + valid.length > limits.maxProducts) {
      throw new ConflictError(`الاستيراد يتجاوز حد باقة «${limits.nameAr}» (${limits.maxProducts} منتج)`, 'PLAN_LIMIT', { available: Math.max(0, limits.maxProducts - n) });
    }
    await this.db.insert(products).values(valid.map((p) => ({ ...p, businessId, searchText: buildSearchText(p.name, p.section, p.description) })));
    await this.cache.invalidate(this.menuKey(businessId));
    return { created: valid.length, errors };
  }

  async update(user: AuthUser, businessId: string, productId: string, input: UpdateProductInput): Promise<Product> {
    await this.access.require(user, businessId, 'catalog.write');
    const current = await this.findOwned(businessId, productId);
    const changes = updateProductSchema.parse(input);
    const was = changes.compareAt === undefined ? current.compareAt : changes.compareAt;
    if (was !== null && was <= (changes.price ?? current.price)) {
      if (changes.compareAt) throw new ValidationError(OFFER_RULE);
      // The price went back up: the offer is over.
      changes.compareAt = null;
    }
    const next = { ...current, ...changes };
    const [row] = await this.db
      .update(products)
      .set({ ...changes, searchText: buildSearchText(next.name, next.section, next.description) })
      .where(eq(products.id, productId))
      .returning();
    // Children carry the parent's name and section: keep them in step.
    if (!current.parentId && (changes.name !== undefined || changes.section !== undefined)) {
      await this.db
        .update(products)
        .set({
          section: next.section,
          name: sql`${next.name} || ' · ' || concat_ws(' / ', ${products.variant}->>'color', ${products.variant}->>'size')`,
        })
        .where(eq(products.parentId, productId));
    }
    await this.cache.invalidate(this.menuKey(businessId));
    return toProduct(row!);
  }

  /** Soft delete: past orders keep referencing the product. */
  async remove(user: AuthUser, businessId: string, productId: string): Promise<void> {
    await this.access.require(user, businessId, 'catalog.write');
    await this.findOwned(businessId, productId);
    await this.db
      .update(products)
      .set({ deletedAt: new Date(), isAvailable: false })
      .where(sql`(${products.id} = ${productId} or ${products.parentId} = ${productId})`);
    await this.cache.invalidate(this.menuKey(businessId));
  }

  invalidateMenu(businessId: string): Promise<void> {
    return this.cache.invalidate(this.menuKey(businessId));
  }

  private async findOwned(businessId: string, productId: string): Promise<ProductRow> {
    const [row] = await this.db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.businessId, businessId), isNull(products.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundError('المنتج');
    return row;
  }

  private menuKey(businessId: string): string {
    return `business:menu:${businessId}`;
  }
}

export function toProduct(row: ProductRow, topSeller = false): Product {
  return {
    id: row.id,
    businessId: row.businessId,
    name: row.name,
    description: row.description,
    section: row.section,
    price: row.price,
    compareAt: row.compareAt,
    imageUrl: row.imageUrl,
    isAvailable: row.isAvailable,
    stock: row.stock,
    sortOrder: row.sortOrder,
    options: row.options,
    isFeatured: row.isFeatured,
    isPopular: row.isFeatured || topSeller,
    parentId: row.parentId,
    variant: row.variant,
    variants: [],
  };
}

/** Puts every child under its parent (children stay in the list too; callers filter). */
export function nestVariants(rows: ProductRow[], popular: Set<string> = new Set()): Product[] {
  const kids = new Map<string, ProductVariant[]>();
  for (const r of rows) {
    if (!r.parentId || !r.variant) continue;
    const list = kids.get(r.parentId) ?? [];
    list.push({ id: r.id, size: r.variant.size, color: r.variant.color, price: r.price, compareAt: r.compareAt, stock: r.stock, isAvailable: r.isAvailable });
    kids.set(r.parentId, list);
  }
  return rows.map((r) => ({ ...toProduct(r, popular.has(r.id)), variants: kids.get(r.id) ?? [] }));
}
