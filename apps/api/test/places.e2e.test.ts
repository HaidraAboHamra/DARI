import type { MapLayers, PlacesSync } from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mapLayers, places } from '../src/infrastructure/database/schema';
import { bootstrap } from '../src/infrastructure/database/seed/bootstrap';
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
  const age = () => h.db.execute(sql`update places set updated_at = now() - interval '1 day'`);

  it('returns the layers and published places, never drafts', async () => {
    const r = await full();
    expect(r.full).toBe(true);
    expect(r.layers.map((l) => l.slug)).toEqual(['pharmacies', 'landmarks']);
    expect(r.places).toHaveLength(4);
    expect(r.places.every((p) => p.isSample)).toBe(true);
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
    expect((await full()).places.map((p) => p.slug).sort()).toEqual(['demo-pharmacy-day', 'demo-pharmacy-unknown']);
  });

  it('shows a new layer without any code change', async () => {
    await h.db.insert(mapLayers).values({ slug: 'parks', nameAr: 'حدائق', icon: 'park', color: '#2F7D5B', sortOrder: 5 });
    expect((await full()).layers.map((l) => l.slug)).toEqual(['parks', 'pharmacies', 'landmarks']);
  });

  it('rejects a bad cursor and an unknown city', async () => {
    expect((await get('yesterday')).statusCode).toBe(400);
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/map/places?city=nowhere' })).statusCode).toBe(404);
  });

  it('tells the live map each business category and hours', async () => {
    const m = (await h.app.inject({ method: 'GET', url: '/api/v1/map/layers?city=salamiyah' })).json<MapLayers>();
    expect(m.businesses.find((b) => b.name === 'صيدلية الشفاء')).toMatchObject({ categorySlug: 'pharmacies', openingHours: expect.any(Array) });
  });

  it('production bootstrap adds the layers but no demo place', async () => {
    await h.db.delete(places);
    await h.db.delete(mapLayers);
    await bootstrap(h.db);
    expect((await h.db.select().from(mapLayers)).map((l) => l.slug).sort()).toEqual(['landmarks', 'pharmacies']);
    expect(await h.db.select().from(places)).toHaveLength(0);
  });
});
