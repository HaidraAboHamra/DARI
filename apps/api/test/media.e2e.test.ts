import { rm } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { businesses, guideArticles, products, propertyListings } from '../src/infrastructure/database/schema';
import { createObjectStorage } from '../src/infrastructure/storage/create-storage';
import { followAddress } from '../src/infrastructure/storage/follow-address';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

function multipart(filename: string, contentType: string, bytes: Buffer) {
  const boundary = '----dari-test-boundary';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload: body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('media uploads (e2e)', () => {
  let h: Harness;
  let token: string;
  beforeAll(async () => {
    process.env.UPLOAD_DIR = './uploads-test';
    h = await createHarness();
    token = await loginAs(h.app, 'citizen');
  });
  afterAll(async () => {
    await h.close();
    await rm('./uploads-test', { recursive: true, force: true });
  });

  it('stores a real image and serves it with immutable caching', async () => {
    const req = multipart('photo.png', 'image/png', PNG);
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/media', headers: { ...auth(token), ...req.headers }, payload: req.payload });
    expect(res.statusCode).toBe(201);
    const { url, contentType, size } = res.json();
    expect(contentType).toBe('image/png');
    expect(size).toBe(PNG.length);

    const served = await h.app.inject({ method: 'GET', url: new URL(url).pathname });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['cache-control']).toContain('immutable');
    // The website and apps embed media from another origin.
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(served.rawPayload.equals(PNG)).toBe(true);
  });

  it('rejects files that only pretend to be images', async () => {
    const req = multipart('evil.png', 'image/png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'));
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/media', headers: { ...auth(token), ...req.headers }, payload: req.payload });
    expect(res.statusCode).toBe(400);
  });

  it('pictures follow the site to a new address, and nothing else is touched', async () => {
    const storage = createObjectStorage(loadEnv());
    const key = '2026/01/0a1b2c3d-1111-4222-8333-444455556666.webp';
    const old = `http://203.0.113.7:8086/media/${key}`, now = storage.publicUrl(key), other = 'https://example.com/media/logo.png';
    const [product] = await h.db.select({ id: products.id, businessId: products.businessId }).from(products).limit(1);
    await h.db.update(products).set({ imageUrl: old }).where(eq(products.id, product!.id));
    await h.db.update(businesses).set({ logoUrl: other, coverUrl: now }).where(eq(businesses.id, product!.businessId));
    await h.db.update(propertyListings).set({ images: [other, old] });
    const image = { url: old, alt: 'صورة', author: 'داري', license: 'تجريبي', licenseUrl: null, sourceUrl: null };
    const [article] = await h.db.update(guideArticles).set({ images: [image] }).returning({ id: guideArticles.id });

    expect(await followAddress(h.db, storage)).toBeGreaterThanOrEqual(1);
    expect((await h.db.select({ url: products.imageUrl }).from(products).where(eq(products.id, product!.id)))[0]!.url).toBe(now);
    expect((await h.db.select({ logo: businesses.logoUrl, cover: businesses.coverUrl }).from(businesses).where(eq(businesses.id, product!.businessId)))[0]).toEqual({ logo: other, cover: now });
    for (const row of await h.db.select({ images: propertyListings.images }).from(propertyListings)) expect(row.images).toEqual([other, now]);
    if (article) expect((await h.db.select({ images: guideArticles.images }).from(guideArticles).where(eq(guideArticles.id, article.id)))[0]!.images).toEqual([{ ...image, url: now }]);
    expect(await followAddress(h.db, storage)).toBe(0);
  });

  it('requires authentication and blocks path traversal', async () => {
    const req = multipart('photo.png', 'image/png', PNG);
    expect((await h.app.inject({ method: 'POST', url: '/api/v1/media', headers: req.headers, payload: req.payload })).statusCode).toBe(401);
    expect((await h.app.inject({ method: 'GET', url: '/media/2026/11/..%2F..%2Fpackage.json' })).statusCode).toBe(404);
  });
});
