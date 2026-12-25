import { type MapLayers, type PlacesSync, SALAMIYAH_BOUNDS } from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapLayers, places, seedVersions } from '../src/infrastructure/database/schema';
import { bootstrap } from '../src/infrastructure/database/seed/bootstrap';
import { LAYERS, REAL_PLACES } from '../src/infrastructure/database/seed/seed-places-data';
import { CacheService } from '../src/infrastructure/redis/cache.service';
import { createHarness, type Harness } from './helpers/harness';

describe('map places and their replication (e2e)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());

  const get = (since?: string) => h.app.inject({ method: 'GET', url: `/api/v1/map/places?city=salamiyah${since ? `&since=${encodeURIComponent(since)}` : ''}` });
  const full = async () => {
    const [city] = (await h.app.inject({ method: 'GET', url: '/api/v1/cities' })).json<{ id: string }[]>();
    await h.app.get(CacheService).invalidate(`map:places:${city!.id}`);
    return (await get()).json<PlacesSync>();
  };
  /** Moves every row into the past, so only later edits count as changes. */
  const age = async () => {
    await h.db.execute(sql`update places set updated_at = now() - interval '1 day'`);
    await h.db.execute(sql`update guide_articles set updated_at = now() - interval '1 day'`); // a guide page is part of its place's card
  };

  it('returns the layers and published places, never drafts', async () => {
    const r = await full();
    expect(r.full).toBe(true);
    expect(r.layers.map((l) => l.slug).slice(0, 3)).toEqual(['pharmacies', 'landmarks', 'health']);
    expect(r.places.filter((p) => p.isSample)).toHaveLength(9);
    expect(r.places.filter((p) => !p.isSample)).toHaveLength(REAL_PLACES.length);
    expect(r.places.map((p) => p.slug)).not.toContain('demo-landmark-draft');
    expect(r.places.find((p) => p.slug === 'demo-pharmacy-unknown')!.openingHours).toBeNull();
  });

  it('sends only what changed, and lists unpublished and deleted places as removed', async () => {
    const before = await full();
    const id = (slug: string) => before.places.find((p) => p.slug === slug)!.id;
    await age();
    expect((await get(before.cursor)).json<PlacesSync>()).toMatchObject({ full: false, places: [], removedIds: [] });

    await h.db.update(places).set({ addressHint: 'جنب الحديقة' }).where(eq(places.slug, 'demo-pharmacy-day'));
    await h.db.update(places).set({ status: 'archived' }).where(eq(places.slug, 'demo-landmark'));
    await h.db.update(places).set({ deletedAt: new Date() }).where(eq(places.slug, 'demo-pharmacy-night'));
    const delta = (await get(before.cursor)).json<PlacesSync>();
    expect(delta.places.map((p) => [p.slug, p.addressHint])).toEqual([['demo-pharmacy-day', 'جنب الحديقة']]);
    expect(delta.removedIds.sort()).toEqual([id('demo-landmark'), id('demo-pharmacy-night')].sort());
    const left = (await full()).places.map((p) => p.slug);
    expect(left).toHaveLength(before.places.length - 2);
    expect(left).not.toContain('demo-landmark');
  });

  it('shows a new layer without any code change', async () => {
    await h.db.insert(mapLayers).values({ slug: 'cinemas', nameAr: 'سينما', icon: 'film', color: '#2F7D5B', sortOrder: 5 });
    expect((await full()).layers[0]!.slug).toBe('cinemas');
  });

  it('keeps every real place inside the map, on a known layer', () => {
    const slugs = new Set(LAYERS.map((l) => l.slug));
    const [w, south, e, n] = SALAMIYAH_BOUNDS;
    expect(REAL_PLACES.filter((p) => !slugs.has(p.layer) || p.lat < south || p.lat > n || p.lng < w || p.lng > e)).toEqual([]);
    expect(new Set(REAL_PLACES.map((p) => p.osm)).size).toBe(REAL_PLACES.length);
  });

  it('rejects a bad cursor and an unknown city', async () => {
    expect((await get('yesterday')).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/map/places?city=nowhere' })).statusCode).toBe(404);
  });

  it('tells the live map each business category and hours', async () => {
    const m = (await h.app.inject({ method: 'GET', url: '/api/v1/map/layers?city=salamiyah' })).json<MapLayers>();
    expect(m.businesses.find((b) => b.name === 'صيدلية الشفاء')).toMatchObject({ categorySlug: 'pharmacies', openingHours: expect.any(Array) });
  });

  it('production bootstrap adds the real places once, and never a demo one', async () => {
    await h.db.delete(places);
    await h.db.delete(mapLayers);
    await h.db.delete(seedVersions);
    await bootstrap(h.db);
    const rows = await h.db.select().from(places);
    expect(rows).toHaveLength(REAL_PLACES.length);
    expect(rows.some((p) => p.isSample)).toBe(false);
    // A place removed later stays removed after the next deploy.
    await h.db.delete(places).where(eq(places.id, rows[0]!.id));
    await bootstrap(h.db);
    expect(await h.db.select().from(places)).toHaveLength(REAL_PLACES.length - 1);
  });
});
