import { DEFAULT_LOYALTY_SETTINGS, type LoyaltySettings } from '@dari/contracts';
import { and, asc, eq, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Database } from '../database.module';
import * as s from '../schema';

const VERSION = 'growth-v1';
/** Shops with one item on offer. */
const ON_OFFER = ['مطعم الشام', 'برغر هاوس', 'سوبرماركت المدينة', 'محل الأناقة للألبسة'];

/**
 * Demo of docs/DELIVERY.md: offers, a code of Dari's own, points and «داري بلس» switched on with
 * the starting numbers, and two saved addresses. Servers with demo data only; runs once.
 */
export async function applyGrowthDemo(db: Database, citizenPhone: string): Promise<boolean> {
  const [done] = await db.select().from(s.seedVersions).where(eq(s.seedVersions.name, VERSION));
  if (done) return false;
  const [citizen] = await db.select().from(s.users).where(eq(s.users.phone, citizenPhone));
  if (!citizen) return false;

  await db.transaction(async (tx) => {
    const size = alias(s.products, 'size');
    for (const name of ON_OFFER) {
      const [item] = await tx
        .select({ id: s.products.id, price: s.products.price })
        .from(s.products)
        .innerJoin(s.businesses, eq(s.businesses.id, s.products.businessId))
        .where(and(eq(s.businesses.name, name), isNull(s.products.parentId), isNull(s.products.deletedAt), notExists(tx.select({ one: sql`1` }).from(size).where(eq(size.parentId, s.products.id)))))
        .orderBy(asc(s.products.sortOrder))
        .limit(1);
      if (item) await tx.update(s.products).set({ compareAt: Math.ceil((item.price * 1.25) / 500) * 500 }).where(eq(s.products.id, item.id));
    }
    await tx.update(s.businesses).set({ freeDeliveryOver: 30_000 }).where(inArray(s.businesses.name, ['برغر هاوس']));
    await tx.insert(s.coupons).values({ code: 'HALA', title: 'أول توصيلة علينا', kind: 'free_delivery', value: 0, minOrder: 5_000, perUser: 1, firstOrder: true }).onConflictDoNothing();
    const on: LoyaltySettings = { points: { ...DEFAULT_LOYALTY_SETTINGS.points, enabled: true }, plus: { ...DEFAULT_LOYALTY_SETTINGS.plus, enabled: true } };
    await tx.insert(s.platformSettings).values({ key: 'loyalty', value: on }).onConflictDoNothing();
    await tx
      .insert(s.userAddresses)
      .values([
        { userId: citizen.id, label: 'البيت', place: { text: 'الحي الشمالي، بناء 4، الطابق الثاني', location: { lat: 35.0162, lng: 37.0519 } }, isDefault: true },
        { userId: citizen.id, label: 'العمل', place: { text: 'السوق الرئيسي، فوق الصيدلية', location: { lat: 35.0118, lng: 37.0534 } } },
      ]);
    await tx.insert(s.loyaltyAccounts).values({ userId: citizen.id, points: 340 }).onConflictDoNothing();
    await tx.insert(s.pointEntries).values({ userId: citizen.id, points: 340, kind: 'order', key: `demo:${citizen.id}`, memo: 'تجريبي' }).onConflictDoNothing();
    await tx.insert(s.seedVersions).values({ name: VERSION });
  });
  return true;
}
