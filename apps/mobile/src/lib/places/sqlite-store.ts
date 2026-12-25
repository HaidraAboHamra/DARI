import type { CityPlace, MapLayerInfo } from '@dari/contracts';
import type { PlacesStore } from './store';

/** The part of expo-sqlite we use (node:sqlite stands in for it in the tests). */
export interface SqlDatabase {
  execAsync(sql: string): Promise<unknown>;
  runAsync(sql: string, params: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
  withExclusiveTransactionAsync(work: (tx: SqlDatabase) => Promise<void>): Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS places (id TEXT PRIMARY KEY NOT NULL, layer TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS places_layer ON places (layer);
CREATE TABLE IF NOT EXISTS map_layers (slug TEXT PRIMARY KEY NOT NULL, sort_order INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
`;

export async function openPlacesStore(db: SqlDatabase): Promise<PlacesStore> {
  await db.execAsync(SCHEMA);
  const state = async (key: string) => (await db.getAllAsync<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [key]))[0]?.value ?? null;

  return {
    async read() {
      const [layers, places, timeZone, syncedAt] = await Promise.all([
        db.getAllAsync<{ body: string }>('SELECT body FROM map_layers ORDER BY sort_order, slug'),
        // Places of a layer switched off on the server stay hidden until it returns.
        db.getAllAsync<{ body: string }>('SELECT body FROM places WHERE layer IN (SELECT slug FROM map_layers) ORDER BY name'),
        state('time_zone'),
        state('synced_at'),
      ]);
      return {
        layers: layers.map((r) => JSON.parse(r.body) as MapLayerInfo),
        places: places.map((r) => JSON.parse(r.body) as CityPlace),
        timeZone: timeZone ?? 'Asia/Damascus',
        syncedAt,
      };
    },

    // Another server or city (test builds can switch): start over with a full copy.
    cursor: async (source) => ((await state('source')) === source ? state('cursor') : null),

    apply: (step, source, at) =>
      db.withExclusiveTransactionAsync(async (tx) => {
        if (step.full) await tx.runAsync('DELETE FROM places', []);
        for (const id of step.removedIds) await tx.runAsync('DELETE FROM places WHERE id = ?', [id]);
        for (const p of step.places) await tx.runAsync('INSERT OR REPLACE INTO places (id, layer, name, body) VALUES (?, ?, ?, ?)', [p.id, p.layer, p.name, JSON.stringify(p)]);
        await tx.runAsync('DELETE FROM map_layers', []);
        for (const l of step.layers) await tx.runAsync('INSERT INTO map_layers (slug, sort_order, body) VALUES (?, ?, ?)', [l.slug, l.sortOrder, JSON.stringify(l)]);
        for (const [key, value] of Object.entries({ source, cursor: step.cursor, time_zone: step.timeZone, synced_at: at })) {
          await tx.runAsync('INSERT OR REPLACE INTO sync_state (key, value) VALUES (?, ?)', [key, value]);
        }
      }),
  };
}
