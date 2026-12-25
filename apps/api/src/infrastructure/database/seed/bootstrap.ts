import { phoneSchema } from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import { loadEnv } from '../../../config/env';
import { createDatabase, createPool, type Database } from '../database.module';
import * as s from '../schema';
import { AREAS, CATEGORIES, SALAMIYAH } from './seed-data';
import { applyGuideDrafts } from './seed-guide-apply';
import { applyRealPlaces } from './seed-places-apply';

/**
 * Production first run: the city, its areas and the service categories and the
 * real places on the map — no demo people, shops or news. `adminPhone` (the owner's real number) becomes the first
 * platform admin; everyone else is promoted from the admin panel afterwards.
 * Idempotent: safe on every deploy.
 */
export async function bootstrap(db: Database, adminPhone?: string): Promise<{ admin: string | null }> {
  await db.transaction(async (tx) => {
    await tx.insert(s.cities).values(SALAMIYAH).onConflictDoNothing({ target: s.cities.slug });
    const [city] = await tx.select().from(s.cities).where(eq(s.cities.slug, SALAMIYAH.slug));
    await tx
      .insert(s.areas)
      .values(AREAS.map((a) => ({ ...a, cityId: city!.id })))
      .onConflictDoNothing();
    await tx
      .insert(s.categories)
      .values(CATEGORIES.map((c, i) => ({ ...c, sortOrder: i })))
      .onConflictDoNothing();
  });
  await applyRealPlaces(db);
  await applyGuideDrafts(db);
  if (!adminPhone) return { admin: null };

  const phone = phoneSchema.parse(adminPhone);
  const [city] = await db.select().from(s.cities).where(eq(s.cities.slug, SALAMIYAH.slug));
  await db
    .insert(s.users)
    .values({ phone, role: 'admin', cityId: city!.id })
    .onConflictDoUpdate({ target: s.users.phone, set: { role: 'admin', updatedAt: sql`now()` } });
  return { admin: phone };
}

if (require.main === module) {
  const env = loadEnv();
  const pool = createPool(env.DATABASE_URL, 2);
  bootstrap(createDatabase(pool), process.env.ADMIN_PHONE || undefined)
    .then((r) => console.log(`✓ city ready${r.admin ? ` · admin ${r.admin}` : ' · set ADMIN_PHONE to create the first admin'}`))
    .catch((err: unknown) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => void pool.end());
}
