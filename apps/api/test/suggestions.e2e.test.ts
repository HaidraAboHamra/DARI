import { rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { ACCOUNT_DELETE_PHRASE, addDays, type AdminGuideArticle, type AdminPlacesPage, type AdminSuggestion, type DutyTable, localDate, type MySuggestion, type Page, type PlacesSync } from '@dari/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditLogs, notifications, places, placeSuggestions } from '../src/infrastructure/database/schema';
import { SUGGESTIONS_PER_DAY } from '../src/modules/map/suggestions.service';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

describe('map suggestions, duty table and guide editing (e2e)', () => {
  let h: Harness;
  let editor: string;
  let citizen: string;
  beforeAll(async () => {
    process.env.UPLOAD_DIR = './uploads-suggestions-test';
    h = await createHarness();
    editor = await loginAs(h.app, 'editor');
    citizen = await loginAs(h.app, 'citizen');
  });
  afterAll(async () => {
    await h.close();
    await rm('./uploads-suggestions-test', { recursive: true, force: true });
  });

  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, token?: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1/${path}`, ...(token && { headers: auth(token) }), ...(payload && { payload }) });
  const map = async (since?: string) => (await call('GET', `map/places?city=salamiyah${since ? `&since=${encodeURIComponent(since)}` : ''}`)).json<PlacesSync>();
  const fresh = (name: string, more: object = {}) => ({ clientKey: randomUUID(), kind: 'new', city: 'salamiyah', proposal: { name, layer: 'pharmacies', lat: 35.0105, lng: 37.0525, phone: '0944 555 666' }, ...more });
  const full = (name: string, more: object = {}) => ({ name, layer: 'pharmacies', addressHint: 'جنب البلدية', lat: 35.0105, lng: 37.0525, phone: '0944555666', whatsapp: null, openingHours: null, published: true, ...more });
  const queue = async (status = 'pending') => (await call('GET', `admin/map/suggestions?city=salamiyah&status=${status}`, editor)).json<Page<AdminSuggestion>>().items;
  const upload = async (token: string) => {
    const b = '----dari';
    const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`), PNG, Buffer.from(`\r\n--${b}--\r\n`)]);
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/media', headers: { ...auth(token), 'content-type': `multipart/form-data; boundary=${b}` }, payload });
    return res.json<{ url: string }>().url;
  };

  it('only a signed-in visitor may suggest, and only holders of places.manage may see or decide', async () => {
    expect((await call('POST', 'map/suggestions', undefined, fresh('x مكان'))).statusCode).toBe(401);
    const id = randomUUID();
    const doors: [Parameters<typeof call>[0], string, object?][] = [
      ['GET', 'admin/map/suggestions?city=salamiyah'],
      ['GET', 'admin/map/suggestions/count?city=salamiyah'],
      ['GET', `admin/map/suggestions/${id}`],
      ['POST', `admin/map/suggestions/${id}/approve`, { action: 'save', place: full('مكان') }],
      ['POST', `admin/map/suggestions/${id}/reject`, { reason: 'لا يصح' }],
      ['GET', 'admin/map/places?city=salamiyah'],
      ['POST', 'admin/map/places?city=salamiyah', full('مكان')],
      ['GET', `admin/map/places/${id}`],
      ['PATCH', `admin/map/places/${id}`, full('مكان')],
      ['DELETE', `admin/map/places/${id}`],
      ['GET', 'admin/map/duty?city=salamiyah&from=2026-12-26&to=2026-12-27'],
      ['PUT', 'admin/map/duty', { city: 'salamiyah', date: '2026-12-26', shifts: [] }],
      ['GET', 'admin/guide/articles/qalaat-shmemis'],
      ['POST', 'admin/guide/articles/qalaat-shmemis/publish', { published: true }],
      ['POST', 'admin/guide/routes/day-in-salamiyah/publish', { published: true }],
    ];
    for (const [method, path, body] of doors) {
      expect((await call(method, path, undefined, body)).statusCode, `${method} ${path}`).toBe(401);
      expect((await call(method, path, citizen, body)).statusCode, `${method} ${path}`).toBe(403);
    }
  });

  it('publishes nothing before approval, then shows it as the manager saved it', async () => {
    const before = await map();
    const sent = await call('POST', 'map/suggestions', citizen, fresh('صيدلية مقترحة'));
    expect(sent.statusCode).toBe(201);
    expect(sent.json<MySuggestion>()).toMatchObject({ status: 'pending', title: 'صيدلية مقترحة' });
    expect((await map()).places).toHaveLength(before.places.length);
    expect((await map(before.cursor)).places.map((p) => p.name)).not.toContain('صيدلية مقترحة');

    const [s] = await queue();
    expect(s).toMatchObject({ kind: 'new', proposal: { phone: '+963944555666' } });
    const res = await call('POST', `admin/map/suggestions/${s!.id}/approve`, editor, { action: 'save', place: full('صيدلية معدّلة', { verified: true }) });
    expect(res.statusCode).toBe(200);
    // At once, past the 30-second cache.
    const added = (await map()).places.find((p) => p.name === 'صيدلية معدّلة');
    expect(added).toMatchObject({ layer: 'pharmacies', addressHint: 'جنب البلدية', isSample: false });
    expect(added!.lastVerifiedAt).toBeTruthy();
    expect((await call('GET', 'map/suggestions/mine', citizen)).json<MySuggestion[]>()[0]).toMatchObject({ status: 'approved' });
    expect(await h.db.select().from(notifications).where(eq(notifications.type, 'map.suggestion'))).toHaveLength(1);
    expect((await h.db.select().from(auditLogs).where(eq(auditLogs.entityId, s!.id))).map((a) => a.action)).toEqual(['suggestion.approved']);
  });

  it('is decided once', async () => {
    await call('POST', 'map/suggestions', citizen, fresh('مكرر'));
    const [s] = await queue();
    // The one approved above is on this very spot.
    expect((await call('GET', `admin/map/suggestions/${s!.id}`, editor)).json<AdminSuggestion>().similar.map((p) => p.name)).toContain('صيدلية معدّلة');
    const both = await Promise.all([
      call('POST', `admin/map/suggestions/${s!.id}/approve`, editor, { action: 'save', place: full('مكرر') }),
      call('POST', `admin/map/suggestions/${s!.id}/reject`, editor, { reason: 'موجودة على الخريطة' }),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await call('POST', `admin/map/suggestions/${s!.id}/reject`, editor, { reason: 'مرة ثانية' })).statusCode).toBe(409);
  });

  it('refusing needs a reason, which reaches the sender; the map stays as it was', async () => {
    await call('POST', 'map/suggestions', citizen, fresh('غير صحيح'));
    const [s] = await queue();
    expect((await call('POST', `admin/map/suggestions/${s!.id}/reject`, editor, { reason: '' })).statusCode).toBe(400);
    expect((await call('POST', `admin/map/suggestions/${s!.id}/reject`, editor, { reason: 'العنوان غير موجود' })).statusCode).toBe(200);
    expect((await call('GET', 'map/suggestions/mine', citizen)).json<MySuggestion[]>()[0]).toMatchObject({ status: 'rejected', reviewNote: 'العنوان غير موجود' });
    expect((await map()).places.map((p) => p.name)).not.toContain('غير صحيح');
  });

  it('stores a resent suggestion once, and keeps other people out of it', async () => {
    const token = await login(h.app, '+963955000001');
    const body = fresh('مرتين');
    const ids = (await Promise.all([1, 2, 3].map(() => call('POST', 'map/suggestions', token, body)))).map((r) => r.json<MySuggestion>().id);
    expect(new Set(ids).size).toBe(1);
    expect((await call('GET', 'map/suggestions/mine', token)).json()).toHaveLength(1);
    expect((await call('GET', 'map/suggestions/mine', citizen)).body).not.toContain('مرتين');
  });

  it('checks the input on the server', async () => {
    const token = await login(h.app, '+963955000002');
    const base = fresh('مكان').proposal;
    for (const proposal of [{ ...base, lat: 33.5, lng: 36.3 }, { ...base, phone: 'abc' }, { ...base, name: '' }, { ...base, layer: 'no-such-layer' }, { ...base, openingHours: [{ day: 9, open: '09:00', close: '10:00' }] }])
      expect((await call('POST', 'map/suggestions', token, fresh('x', { proposal }))).statusCode, JSON.stringify(proposal)).toBe(400);
    expect((await call('POST', 'map/suggestions', token, { clientKey: randomUUID(), kind: 'correction', placeId: randomUUID(), gone: true })).statusCode).toBe(404);
  });

  it('takes only photos the sender uploaded here', async () => {
    const token = await login(h.app, '+963955000003');
    const mine = await upload(token);
    const theirs = await upload(citizen);
    expect((await call('POST', 'map/suggestions', token, fresh('بصورة', { photos: [theirs] }))).statusCode).toBe(400);
    expect((await call('POST', 'map/suggestions', token, fresh('بصورة', { photos: ['https://evil.example/2026/12/track.png'] }))).statusCode).toBe(400);
    expect((await call('POST', 'map/suggestions', token, fresh('بصورة', { photos: [mine, mine, mine, mine] }))).statusCode).toBe(400);
    expect((await call('POST', 'map/suggestions', token, fresh('بصورة', { photos: [mine] }))).statusCode).toBe(201);
    expect((await queue()).find((s) => s.title === 'بصورة')!.photos).toEqual([mine]);
  });

  it(`stops one person at ${SUGGESTIONS_PER_DAY} a day, others not`, async () => {
    const token = await login(h.app, '+963955000004');
    const codes: number[] = [];
    for (let i = 0; i <= SUGGESTIONS_PER_DAY; i++) codes.push((await call('POST', 'map/suggestions', token, fresh(`كثير ${i}`))).statusCode);
    expect(codes).toEqual([...Array<number>(SUGGESTIONS_PER_DAY).fill(201), 429]);
    expect((await call('POST', 'map/suggestions', await login(h.app, '+963955000005'), fresh('غيره'))).statusCode).toBe(201);
  });

  it('a correction changes the place only after approval, and phones hear of it', async () => {
    const start = await map();
    const place = start.places.find((p) => p.slug === 'demo-pharmacy-4')!;
    const token = await login(h.app, '+963955000006');
    await call('POST', 'map/suggestions', token, { clientKey: randomUUID(), kind: 'correction', placeId: place.id, proposal: { phone: '0933111222' } });
    const s = (await queue()).find((x) => x.place?.id === place.id)!;
    expect(s.proposal).toEqual({ phone: '+963933111222' });
    expect((await map()).places.find((p) => p.id === place.id)!.phone).toBe(place.phone);
    const { name, layer, addressHint, lat, lng, whatsapp, openingHours } = place;
    await call('POST', `admin/map/suggestions/${s.id}/approve`, editor, { action: 'save', place: { name, layer, addressHint, lat, lng, whatsapp, openingHours, phone: '0933111222', published: true } });
    expect((await map(start.cursor)).places.find((p) => p.id === place.id)!.phone).toBe('+963933111222');
  });

  it('«لم يعد موجوداً» takes the place off the map and off phones', async () => {
    const start = await map();
    const place = start.places.find((p) => p.slug === 'demo-pharmacy-5')!;
    const token = await login(h.app, '+963955000007');
    await call('POST', 'map/suggestions', token, { clientKey: randomUUID(), kind: 'correction', placeId: place.id, gone: true });
    const s = (await queue()).find((x) => x.gone)!;
    expect((await call('POST', `admin/map/suggestions/${s.id}/approve`, editor, { action: 'remove' })).statusCode).toBe(200);
    expect((await map()).places.map((p) => p.id)).not.toContain(place.id);
    expect((await map(start.cursor)).removedIds).toContain(place.id);
  });

  it('finds, edits, hides and removes places, with a trace of who changed what', async () => {
    const list = (await call('GET', `admin/map/places?city=salamiyah&q=${encodeURIComponent('صيدليه معدله')}`, editor)).json<AdminPlacesPage>();
    expect(list.items.map((p) => p.name)).toEqual(['صيدلية معدّلة']);
    const { id } = list.items[0]!;
    expect((await call('PATCH', `admin/map/places/${id}`, editor, full('صيدلية معدّلة', { published: false }))).statusCode).toBe(200);
    expect((await map()).places.map((p) => p.id)).not.toContain(id);
    const log = (await h.db.select().from(auditLogs).where(eq(auditLogs.entityId, id))).find((a) => a.action === 'place.updated')!;
    expect(log.changes).toEqual({ status: { from: 'published', to: 'draft' } });
    expect((await call('DELETE', `admin/map/places/${id}`, editor)).statusCode).toBe(204);
    expect((await call('GET', `admin/map/places/${id}`, editor)).statusCode).toBe(404);
    expect((await h.db.select().from(places).where(eq(places.id, id)))[0]!.deletedAt).toBeTruthy();
  });

  it('saves a duty day, shows it on the map, and replaces it whole', async () => {
    const today = localDate(new Date(), 'Asia/Damascus');
    const start = await map();
    const [a, b] = start.places.filter((p) => p.layer === 'pharmacies');
    const landmark = start.places.find((p) => p.layer !== 'pharmacies')!;
    const save = (date: string, shifts: object[]) => call('PUT', 'admin/map/duty', editor, { city: 'salamiyah', date, shifts });

    expect((await save(today, [{ placeId: a!.id, from: '20:00', to: '08:00' }, { placeId: b!.id, from: null, to: null }])).statusCode).toBe(200);
    const delta = await map(start.cursor);
    expect(delta.places.find((p) => p.id === a!.id)!.duty).toEqual([{ date: today, from: '20:00', to: '08:00' }]);
    expect((await map()).places.find((p) => p.id === b!.id)!.duty).toEqual([{ date: today, from: null, to: null }]);

    await save(today, [{ placeId: b!.id, from: '09:00', to: '17:00' }]);
    expect((await map()).places.find((p) => p.id === a!.id)!.duty).toBeUndefined();
    const table = (await call('GET', `admin/map/duty?city=salamiyah&from=${today}&to=${addDays(today, 6)}`, editor)).json<DutyTable>();
    expect(table.days).toHaveLength(7);
    expect(table.days[0]!.shifts).toEqual([{ placeId: b!.id, name: b!.name, from: '09:00', to: '17:00' }]);

    expect((await save(addDays(today, -2), [])).statusCode).toBe(400);
    expect((await save(addDays(today, 200), [])).statusCode).toBe(400);
    expect((await save(today, [{ placeId: landmark.id, from: null, to: null }])).statusCode).toBe(400);
  });

  it('publishes a guide page only when every written fact is confirmed', async () => {
    const path = 'admin/guide/articles/qalaat-shmemis';
    const draft = (await call('GET', path, editor)).json<AdminGuideArticle>();
    expect(draft.blockers.length).toBeGreaterThan(0);
    expect((await call('POST', `${path}/publish`, editor, { published: true })).statusCode).toBe(400);
    expect((await call('GET', 'guide/articles/qalaat-shmemis')).statusCode).toBe(404);

    const { name, summary, description, history, images, directions, bestTime, duration, siteCondition, safety, editorNote } = draft;
    const body = { name, summary: summary ?? 'نبذة', description: description ?? 'وصف', history, images, directions, bestTime, duration, siteCondition, safety, editorNote, sources: [{ title: 'مصدر', url: null }], unconfirmed: [], reviewed: true };
    expect((await call('PUT', path, editor, { ...body, images: [{ url: 'https://evil.example/2026/12/x.png', alt: 'صورة', author: 'أحد', license: 'CC0', licenseUrl: null, sourceUrl: null }] })).statusCode).toBe(400);
    const saved = await call('PUT', path, editor, body);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json<AdminGuideArticle>()).toMatchObject({ blockers: [], status: 'draft' });
    expect((await call('GET', 'guide/articles/qalaat-shmemis')).statusCode).toBe(404);
    expect((await call('POST', `${path}/publish`, editor, { published: true })).statusCode).toBe(200);
    expect((await call('GET', 'guide/articles/qalaat-shmemis')).json<AdminGuideArticle>()).toMatchObject({ name, editorNote: null, needsReview: [] });
    // A published page cannot be saved with something unconfirmed in it.
    expect((await call('PUT', path, editor, { ...body, unconfirmed: ['summary'] })).statusCode).toBe(400);
    await call('POST', `${path}/publish`, editor, { published: false });
    expect((await call('GET', 'guide/articles/qalaat-shmemis')).statusCode).toBe(404);
  });

  it('forgets the suggestions of a deleted account', async () => {
    const token = await login(h.app, '+963955000008');
    await call('POST', 'map/suggestions', token, fresh('سيُمحى'));
    const count = async () => (await h.db.select().from(placeSuggestions)).filter((s) => s.proposal.name === 'سيُمحى').length;
    expect(await count()).toBe(1);
    const res = await call('DELETE', 'me', token, { confirm: ACCOUNT_DELETE_PHRASE });
    expect(res.statusCode, res.body).toBeLessThan(300);
    expect(await count()).toBe(0);
  });
});
