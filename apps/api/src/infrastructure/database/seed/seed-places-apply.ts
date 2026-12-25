import { eq } from 'drizzle-orm';
import type { Database } from '../database.module';
import * as s from '../schema';
import { SALAMIYAH } from './seed-data';
import { daily, LAYERS, REAL_PLACES } from './seed-places-data';

async function context(db: Database) {
  const [city] = await db.select().from(s.cities).where(eq(s.cities.slug, SALAMIYAH.slug));
  const layerId = new Map((await db.select().from(s.mapLayers)).map((l) => [l.slug, l.id]));
  return { cityId: city!.id, layerId };
}

/** Runs `work` once per database, so edits and removals made later are never undone by a deploy. */
export async function once(db: Database, version: string, work: (tx: Parameters<Parameters<Database['transaction']>[0]>[0]) => Promise<unknown>): Promise<boolean> {
  const [done] = await db.select().from(s.seedVersions).where(eq(s.seedVersions.name, version));
  if (done) return false;
  await db.transaction(async (tx) => {
    await work(tx);
    await tx.insert(s.seedVersions).values({ name: version });
  });
  return true;
}

/** The map's layers and the city's real places: every environment, production included. */
export async function applyRealPlaces(db: Database): Promise<boolean> {
  await db.insert(s.mapLayers).values(LAYERS).onConflictDoNothing({ target: s.mapLayers.slug });
  const { cityId, layerId } = await context(db);
  return once(db, 'places-osm-v1', (tx) =>
    tx
      .insert(s.places)
      .values(REAL_PLACES.map(({ layer, osm, ...p }) => ({ ...p, slug: `osm-${osm}`, layerId: layerId.get(layer)!, cityId, status: 'published' as const })))
      .onConflictDoNothing({ target: s.places.slug }),
  );
}

/**
 * DEMO places for development and the test server only (production runs `bootstrap`, never this).
 * Invented on purpose, numbers included, and marked «تجريبي» in the apps.
 */
const DEMO = [
  { layer: 'pharmacies', slug: 'demo-pharmacy-day', name: 'صيدلية تجريبية (نهار)', addressHint: 'تجريبي: جنب الساحة', lat: 35.0122, lng: 37.0541, openingHours: daily(['09:00', '17:00']), ...contact(1) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-night', name: 'صيدلية تجريبية (ليل)', addressHint: 'تجريبي: مقابل الفرن', lat: 35.0125, lng: 37.0545, openingHours: daily(['18:00', '03:00']), ...contact(2) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-unknown', name: 'صيدلية تجريبية (دوام مجهول)', addressHint: null, lat: 35.0068, lng: 37.0478, openingHours: null },
  { layer: 'pharmacies', slug: 'demo-pharmacy-4', name: 'صيدلية الياسمين', addressHint: 'تجريبي: جنب المشفى الوطني', lat: 35.0151, lng: 37.0451, openingHours: daily(['00:00', '00:00']), ...contact(4) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-5', name: 'صيدلية النور', addressHint: 'تجريبي: أول طريق حمص', lat: 35.0079, lng: 37.0531, openingHours: daily(['08:30', '14:00'], ['17:00', '22:00']), ...contact(5) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-6', name: 'صيدلية الأمل', addressHint: 'تجريبي: مقابل الحديقة العامة', lat: 35.0141, lng: 37.0405, openingHours: daily(['09:00', '23:00']), ...contact(6) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-7', name: 'صيدلية السلامة', addressHint: 'تجريبي: شارع الثورة', lat: 35.0121, lng: 37.0579, openingHours: daily(['10:00', '21:00']), ...contact(7) },
  { layer: 'pharmacies', slug: 'demo-pharmacy-8', name: 'صيدلية الرحمة', addressHint: 'تجريبي: حي المساكن', lat: 35.0105, lng: 37.0389, openingHours: daily(['16:00', '01:00']), ...contact(8) },
  { layer: 'landmarks', slug: 'demo-landmark', name: 'معلم تجريبي', addressHint: 'تجريبي', lat: 35.0205, lng: 37.0402, openingHours: null },
  { layer: 'landmarks', slug: 'demo-landmark-draft', name: 'مسودة تجريبية', addressHint: null, lat: 35.0, lng: 37.06, openingHours: null, status: 'draft' as const },
];

function contact(n: number) {
  const phone = `+96390000010${n}`;
  return { phone, whatsapp: phone, lastVerifiedAt: new Date('2026-12-25T09:00:00Z') };
}

export async function applyPlacesDemo(db: Database): Promise<boolean> {
  const { cityId, layerId } = await context(db);
  return once(db, 'places-demo-v1', (tx) =>
    tx.insert(s.places).values(DEMO.map(({ layer, ...p }) => ({ status: 'published' as const, ...p, layerId: layerId.get(layer)!, cityId, isSample: true }))),
  );
}
