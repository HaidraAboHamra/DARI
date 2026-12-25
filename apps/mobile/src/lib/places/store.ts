import type { CityPlace, MapLayerInfo, PlacesSync } from '@dari/contracts';

/** What the phone holds: a read-only replica of the city's published places. */
export interface PlacesCopy {
  layers: MapLayerInfo[];
  places: CityPlace[];
  timeZone: string;
  /** When the phone last heard from the server (ISO); null = never. */
  syncedAt: string | null;
}

export interface PlacesStore {
  read(): Promise<PlacesCopy>;
  /** Cursor of the last applied step, for this server and city. */
  cursor(source: string): Promise<string | null>;
  /** Applies one step completely or not at all. */
  apply(step: PlacesSync, source: string, at: string): Promise<void>;
}

export type FetchStep = (since: string | null) => Promise<PlacesSync>;

/**
 * One replication round, server (PostgreSQL) → phone (SQLite). The server is the only writer,
 * so there is nothing to merge: changed rows replace, removed ids go. If the connection drops,
 * nothing was applied and the next round starts from the same cursor.
 */
export async function syncPlaces(store: PlacesStore, fetchStep: FetchStep, source: string, now = () => new Date().toISOString()): Promise<void> {
  const step = await fetchStep(await store.cursor(source));
  await store.apply(step, source, now());
}
