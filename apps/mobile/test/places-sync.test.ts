import { DatabaseSync } from 'node:sqlite';
import type { CityPlace, PlacesSync } from '@dari/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { openPlacesStore, type SqlDatabase } from '../src/lib/places/sqlite-store';
import { type PlacesStore, syncPlaces } from '../src/lib/places/store';

/** Real SQLite (Node's) behind expo-sqlite's interface. */
function memoryDatabase(): SqlDatabase {
  const db = new DatabaseSync(':memory:');
  const self: SqlDatabase = {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params) => db.prepare(sql).run(...params),
    getAllAsync: async <T,>(sql: string, params: (string | number | null)[] = []) => db.prepare(sql).all(...params) as T[],
    withExclusiveTransactionAsync: async (work) => {
      db.exec('BEGIN EXCLUSIVE');
      try {
        await work(self);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return self;
}

const place = (id: string, name = id, layer = 'pharmacies'): CityPlace => ({ id, slug: id, layer, name, addressHint: null, lat: 35, lng: 37, phone: null, whatsapp: null, openingHours: null, lastVerifiedAt: null, isSample: true, businessId: null });
const layers = [{ slug: 'pharmacies', nameAr: 'صيدليات', icon: 'health', color: '#000', sortOrder: 1, businessCategorySlug: null }];
const step = (o: Partial<PlacesSync>): PlacesSync => ({ full: false, cursor: 'c', timeZone: 'Asia/Damascus', layers, places: [], removedIds: [], ...o });

describe('places replica on the phone', () => {
  let store: PlacesStore;
  beforeEach(async () => {
    store = await openPlacesStore(memoryDatabase());
  });
  const names = async () => (await store.read()).places.map((p) => p.name);
  const sync = (s: PlacesSync, source = 'A') => syncPlaces(store, async () => s, source, () => '2026-12-25T10:00:00.000Z');

  it('starts empty and says it never synced', async () => {
    expect(await store.read()).toMatchObject({ places: [], layers: [], syncedAt: null });
  });

  it('takes a full copy, then only changes and removals, sending its cursor back', async () => {
    const asked: (string | null)[] = [];
    const run = (s: PlacesSync) => syncPlaces(store, async (since) => (asked.push(since), s), 'A', () => 'now');
    await run(step({ full: true, cursor: 'c1', places: [place('1', 'أ'), place('2', 'ب'), place('3', 'ج')] }));
    await run(step({ cursor: 'c2', places: [place('2', 'ب جديدة')], removedIds: ['3', 'never-seen'] }));
    expect(asked).toEqual([null, 'c1']);
    expect(await names()).toEqual(['أ', 'ب جديدة']);
    expect(await store.cursor('A')).toBe('c2');
  });

  it('gives the same result when a step arrives twice', async () => {
    await sync(step({ full: true, places: [place('1'), place('2')] }));
    const change = step({ places: [place('4')], removedIds: ['1'] });
    await sync(change);
    await sync(change);
    expect(await names()).toEqual(['2', '4']);
  });

  it('keeps everything, cursor included, when the connection drops', async () => {
    await sync(step({ full: true, cursor: 'c1', places: [place('1')] }));
    await expect(syncPlaces(store, () => Promise.reject(new Error('offline')), 'A')).rejects.toThrow('offline');
    expect(await names()).toEqual(['1']);
    expect(await store.cursor('A')).toBe('c1');
  });

  it('undoes a step that fails half-way', async () => {
    await sync(step({ full: true, cursor: 'c1', places: [place('1')] }));
    await expect(sync(step({ full: true, cursor: 'c2', places: [place('2'), { ...place('3'), name: null as never }] }))).rejects.toThrow();
    expect(await names()).toEqual(['1']);
    expect(await store.cursor('A')).toBe('c1');
  });

  it('asks for a full copy after switching server, and hides places of a layer switched off', async () => {
    await sync(step({ full: true, cursor: 'c1', places: [place('1'), place('2', '2', 'landmarks')] }));
    expect(await store.cursor('B')).toBeNull();
    expect(await names()).toEqual(['1']);
  });
});
