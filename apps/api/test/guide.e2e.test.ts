import type { GuideArticle, GuideIndex, GuideRoute, PlacesSync } from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guideArticles, guideRoutes, places, seedVersions } from '../src/infrastructure/database/schema';
import { bootstrap } from '../src/infrastructure/database/seed/bootstrap';
import { GUIDE_DRAFTS } from '../src/infrastructure/database/seed/seed-guide-data';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';

describe('tourist guide (e2e)', () => {
  let h: Harness;
  let editor: string;
  let citizen: string;
  beforeAll(async () => {
    h = await createHarness();
    editor = await loginAs(h.app, 'editor');
    citizen = await loginAs(h.app, 'citizen');
  });
  afterAll(() => h.close());

  const get = (path: string, token?: string) => h.app.inject({ method: 'GET', url: `/api/v1/${path}`, ...(token && { headers: auth(token) }) });
  const index = async (token?: string) => (await get('guide?city=salamiyah', token)).json<GuideIndex>();

  it('shows visitors only what is published, and staff the drafts too', async () => {
    for (const who of [undefined, citizen]) {
      const i = await index(who);
      expect(i.articles.map((a) => a.slug)).toEqual(['demo-landmark']);
      expect(i.routes.map((r) => [r.slug, r.stopCount])).toEqual([['demo-day', 4]]);
    }
    const all = await index(editor);
    expect(all.articles.filter((a) => a.status === 'draft').map((a) => a.slug).sort()).toEqual(GUIDE_DRAFTS.map((d) => d.slug).sort());
    expect(all.routes.map((r) => r.slug)).toContain('day-in-salamiyah');
  });

  it('hides a draft page and route from everyone but staff', async () => {
    for (const path of ['guide/articles/qalaat-shmemis', 'guide/routes/day-in-salamiyah', 'guide/articles/nothing']) {
      expect((await get(path)).statusCode).toBe(404);
      expect((await get(path, citizen)).statusCode).toBe(404);
    }
    const castle = (await get('guide/articles/qalaat-shmemis', editor)).json<GuideArticle>();
    expect(castle).toMatchObject({ status: 'draft', safety: null, bestTime: null, duration: null, place: { name: 'قلعة شميميس' } });
    expect(castle.place!.lat).toBeCloseTo(35.0368, 3);
    expect(castle.place!.lng).toBeCloseTo(37.0135, 2);
    // Unknown fields and unconfirmed ones alike are marked «يحتاج مراجعة».
    expect(castle.needsReview).toEqual(expect.arrayContaining(['history', 'images', 'bestTime', 'duration', 'safety']));
    expect(castle.editorNote).toBeTruthy();
    const route = (await get('guide/routes/day-in-salamiyah', editor)).json<GuideRoute>();
    expect(route.stops.map((s) => s.place.name)).toEqual(['مقام الإمام إسماعيل', 'الحمام الأثري', 'السور الروماني', 'نافورة السلمية', 'قلعة شميميس']);
    expect(route.stops.every((s) => s.articleSlug === null)).toBe(true);
  });

  it('never sends review notes to visitors', async () => {
    await h.db.update(guideArticles).set({ editorNote: 'سري', unconfirmed: ['history'] }).where(eq(guideArticles.slug, 'demo-landmark'));
    expect((await get('guide/articles/demo-landmark')).json<GuideArticle>()).toMatchObject({ needsReview: [], editorNote: null });
    expect((await get('guide/articles/demo-landmark')).body).not.toContain('سري');
  });

  it('keeps the stops in order and labels the paid one', async () => {
    const r = (await get('guide/routes/demo-day')).json<GuideRoute>();
    expect(r.stops.map((s) => [s.place.slug, s.isAd])).toEqual([
      ['demo-landmark', false],
      ['demo-pharmacy-4', false],
      ['demo-pharmacy-day', true],
      ['demo-pharmacy-5', false],
    ]);
    expect(r.stops[0]!.articleSlug).toBe('demo-landmark');
    await h.db.update(places).set({ deletedAt: new Date() }).where(eq(places.slug, 'demo-pharmacy-4'));
    expect((await get('guide/routes/demo-day')).json<GuideRoute>().stops).toHaveLength(3);
  });

  it('gives the map card its guide link, and tells offline copies when it changes', async () => {
    const all = (await get('map/places?city=salamiyah')).json<PlacesSync>();
    const slugOf = (r: PlacesSync, place: string) => r.places.find((p) => p.slug === place)?.guideSlug;
    expect(slugOf(all, 'demo-landmark')).toBe('demo-landmark');
    expect(slugOf(all, 'osm-n572556364')).toBeNull(); // still a draft
    await h.db.execute(sql`update places set updated_at = now() - interval '1 day'`);
    await h.db.execute(sql`update guide_articles set updated_at = now() - interval '1 day'`);
    await h.db.update(guideArticles).set({ status: 'published' }).where(eq(guideArticles.slug, 'qalaat-shmemis'));
    const delta = (await get(`map/places?city=salamiyah&since=${encodeURIComponent(all.cursor)}`)).json<PlacesSync>();
    expect(delta.places.map((p) => [p.slug, p.guideSlug])).toEqual([['osm-n572556364', 'qalaat-shmemis']]);
  });

  it('production gets the drafts once, unpublished, and no demo page', async () => {
    await h.db.delete(guideRoutes);
    await h.db.delete(guideArticles);
    await h.db.delete(seedVersions).where(eq(seedVersions.name, 'guide-drafts-v1'));
    await bootstrap(h.db);
    await bootstrap(h.db);
    const rows = await h.db.select().from(guideArticles);
    expect(rows).toHaveLength(GUIDE_DRAFTS.length);
    expect(rows.every((a) => a.status === 'draft' && !a.isSample && a.placeId)).toBe(true);
    expect((await h.db.select().from(guideRoutes)).map((r) => r.status)).toEqual(['draft']);
    expect(await index()).toEqual({ articles: [], routes: [] });
  });
});
