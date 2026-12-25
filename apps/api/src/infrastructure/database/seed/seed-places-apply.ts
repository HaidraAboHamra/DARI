import type { OpeningHours } from '@dari/contracts';
import { eq } from 'drizzle-orm';
import type { Database } from '../database.module';
import * as s from '../schema';
import { SALAMIYAH } from './seed-data';

/** The first two layers. Reference data, so production gets them too (without any place). */
const LAYERS = [
  { slug: 'pharmacies', nameAr: 'صيدليات', icon: 'health', color: '#2F8F83', sortOrder: 10, businessCategorySlug: 'pharmacies' },
  { slug: 'landmarks', nameAr: 'معالم', icon: 'landmark', color: '#8A6A24', sortOrder: 20, businessCategorySlug: null },
];

/** Idempotent, and keeps later edits (name, colour, order) made in the database. */
export async function ensureMapLayers(db: Database): Promise<void> {
  await db.insert(s.mapLayers).values(LAYERS).onConflictDoNothing({ target: s.mapLayers.slug });
}

const VERSION = 'places-demo-v1';
const daily = (open: string, close: string): OpeningHours => [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open, close }));

/**
 * DEMO places for development and tests only (production runs `bootstrap`, never this).
 * Invented on purpose and marked «تجريبي»: a day shift, a shift past midnight, unknown hours, a draft.
 */
const DEMO = [
  { layer: 'pharmacies', slug: 'demo-pharmacy-day', name: 'صيدلية تجريبية (نهار)', addressHint: 'تجريبي: جنب الساحة', lat: 35.0122, lng: 37.0541, openingHours: daily('09:00', '17:00') },
  { layer: 'pharmacies', slug: 'demo-pharmacy-night', name: 'صيدلية تجريبية (ليل)', addressHint: 'تجريبي: مقابل الفرن', lat: 35.0125, lng: 37.0545, openingHours: daily('18:00', '03:00') },
  { layer: 'pharmacies', slug: 'demo-pharmacy-unknown', name: 'صيدلية تجريبية (دوام مجهول)', addressHint: null, lat: 35.0068, lng: 37.0478, openingHours: null },
  { layer: 'landmarks', slug: 'demo-landmark', name: 'معلم تجريبي', addressHint: 'تجريبي', lat: 35.0205, lng: 37.0402, openingHours: null },
  { layer: 'landmarks', slug: 'demo-landmark-draft', name: 'مسودة تجريبية', addressHint: null, lat: 35.0, lng: 37.06, openingHours: null, status: 'draft' as const },
];

export async function applyPlacesDemo(db: Database): Promise<boolean> {
  await ensureMapLayers(db);
  const [done] = await db.select().from(s.seedVersions).where(eq(s.seedVersions.name, VERSION));
  if (done) return false;
  const [city] = await db.select().from(s.cities).where(eq(s.cities.slug, SALAMIYAH.slug));
  const layerId = new Map((await db.select().from(s.mapLayers)).map((l) => [l.slug, l.id]));
  await db.transaction(async (tx) => {
    await tx.insert(s.places).values(DEMO.map(({ layer, ...p }) => ({ status: 'published' as const, ...p, layerId: layerId.get(layer)!, cityId: city!.id, isSample: true })));
    await tx.insert(s.seedVersions).values({ name: VERSION });
  });
  return true;
}
