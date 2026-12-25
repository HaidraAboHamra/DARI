import { openDatabaseAsync } from 'expo-sqlite';
import { openPlacesStore, type SqlDatabase } from './sqlite-store';
import type { PlacesStore } from './store';

let store: Promise<PlacesStore> | null = null;

/** The phone's places database (one connection for the whole app). */
export function placesStore(): Promise<PlacesStore> {
  store ??= openDatabaseAsync('dari-places.db').then((db) => openPlacesStore(db as unknown as SqlDatabase));
  store.catch(() => {
    store = null;
  });
  return store;
}
