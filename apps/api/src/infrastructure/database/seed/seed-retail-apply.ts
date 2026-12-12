import { DEFAULT_SCALE, internalBarcode, type StockUnit, variantMatrix, variantName } from '@dari/contracts';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { buildSearchText } from '../../../modules/directory/search-text';
import type { Database } from '../database.module';
import * as s from '../schema';

const VERSION = 'retail-v1';

/** Clothes and shoes sold by size × colour (each pair its own stock and shelf barcode). */
const APPAREL = [
  { name: 'قميص قطن رجالي', section: 'رجالي', price: 120_000, sizes: ['S', 'M', 'L', 'XL'], colors: ['أبيض', 'كحلي', 'أسود'], description: 'قطن مصري 100٪، قصّة مريحة.' },
  { name: 'فستان صيفي', section: 'نسائي', price: 175_000, sizes: ['S', 'M', 'L'], colors: ['وردي', 'أزرق', 'بيج'], description: 'قماش خفيف بطبعة ناعمة.' },
  { name: 'حذاء رياضي', section: 'أحذية', price: 250_000, sizes: ['40', '41', '42', '43', '44'], colors: ['أبيض', 'أسود'], description: 'نعل مرن للمشي اليومي.' },
];

/** Medicines with their active ingredient; some need a prescription. */
const MEDICINES: { name: string; price?: number; section?: string; generic: string; rx?: boolean }[] = [
  { name: 'بنادول 500 ملغ', generic: 'Paracetamol' },
  { name: 'سيتامول شراب أطفال', price: 12_000, section: 'مسكنات', generic: 'Paracetamol' },
  { name: 'بروفين 400 ملغ', price: 11_000, section: 'مسكنات', generic: 'Ibuprofen' },
  { name: 'أموكسيل 500 ملغ', price: 22_000, section: 'مضادات حيوية', generic: 'Amoxicillin', rx: true },
  { name: 'فولتارين جل', price: 28_000, section: 'مراهم', generic: 'Diclofenac' },
];

/** Goods weighed on the shop's label scale: the item code (PLU) programmed on the scale. */
const WEIGHED: { name: string; price?: number; section?: string; plu: string; unit: StockUnit }[] = [
  { name: 'بندورة - كغ', plu: '101', unit: 'kg' },
  { name: 'جبنة بلدية - كغ', price: 60_000, section: 'ألبان وأجبان', plu: '102', unit: 'kg' },
  { name: 'لحمة غنم - كغ', price: 160_000, section: 'لحوم', plu: '103', unit: 'kg' },
];

/**
 * Demo upgrade «retail v1» (docs/RETAIL.md): the demo merchant also runs a clothes shop,
 * a pharmacy and a supermarket on the Pro plan, each set up the way its pack expects.
 * Idempotent: runs once per database.
 */
export async function applyRetailDemo(db: Database, merchantPhone: string): Promise<boolean> {
  const [done] = await db.select().from(s.seedVersions).where(eq(s.seedVersions.name, VERSION));
  if (done) return false;
  const [merchant] = await db.select().from(s.users).where(eq(s.users.phone, merchantPhone));
  if (!merchant) return false;

  await db.transaction(async (tx) => {
    const named = async (name: string) => (await tx.select().from(s.businesses).where(eq(s.businesses.name, name)))[0];
    const shop = await named('محل الأناقة للألبسة');
    const pharmacy = await named('صيدلية الشفاء');
    const market = await named('سوبرماركت المدينة');
    const ids = [shop, pharmacy, market].filter((b) => !!b).map((b) => b!.id);
    if (!ids.length) return;

    await tx
      .insert(s.businessMembers)
      .values(ids.map((businessId) => ({ businessId, userId: merchant.id, role: 'owner' as const })))
      .onConflictDoNothing();
    await tx
      .update(s.businesses)
      .set({ plan: 'pro', planExpiresAt: new Date(Date.now() + 365 * 86_400_000) })
      .where(inArray(s.businesses.id, ids));

    // Product by name in a business, created when missing.
    const product = async (businessId: string, p: { name: string; price?: number; section?: string; description?: string }) => {
      const [found] = await tx
        .select()
        .from(s.products)
        .where(and(eq(s.products.businessId, businessId), eq(s.products.name, p.name), isNull(s.products.deletedAt)));
      if (found) return found;
      const [row] = await tx
        .insert(s.products)
        .values({ businessId, name: p.name, price: p.price ?? 0, section: p.section ?? null, description: p.description ?? null, searchText: buildSearchText(p.name, p.section, p.description) })
        .returning();
      return row!;
    };

    if (shop) {
      await tx.update(s.businesses).set({ acceptsOrders: true }).where(eq(s.businesses.id, shop.id));
      let code = 1;
      for (const [n, a] of APPAREL.entries()) {
        const parent = await product(shop.id, a);
        const pairs = variantMatrix(a.sizes, a.colors);
        const children = await tx
          .insert(s.products)
          .values(
            pairs.map((v, i) => ({
              businessId: shop.id,
              parentId: parent.id,
              variant: v,
              name: variantName(a.name, v),
              section: a.section,
              description: a.description,
              price: a.price,
              // A few pairs sold out, so the picker shows greyed sizes.
              stock: (i + n) % 5 === 4 ? 0 : 2 + ((i * 3 + n) % 6),
              sortOrder: i,
              searchText: buildSearchText(a.name, a.section, [v.color, v.size].join(' ')),
            })),
          )
          .returning({ id: s.products.id });
        await tx.insert(s.productBarcodes).values(children.map((c) => ({ businessId: shop.id, productId: c.id, barcode: internalBarcode(code++) })));
      }
    }

    if (pharmacy) {
      for (const m of MEDICINES) {
        const p = await product(pharmacy.id, m);
        await tx
          .insert(s.inventoryItems)
          .values({ productId: p.id, businessId: pharmacy.id, unit: 'box', trackBatches: true, genericName: m.generic, rxOnly: !!m.rx })
          .onConflictDoNothing();
      }
    }

    if (market) {
      await tx
        .insert(s.retailSettings)
        .values({ businessId: market.id, scale: { ...DEFAULT_SCALE, enabled: true } })
        .onConflictDoNothing();
      for (const w of WEIGHED) {
        const p = await product(market.id, w);
        await tx
          .insert(s.inventoryItems)
          .values({ productId: p.id, businessId: market.id, unit: w.unit, soldByWeight: true, plu: w.plu })
          .onConflictDoNothing();
      }
    }
    await tx.insert(s.seedVersions).values({ name: VERSION });
  });
  return true;
}
