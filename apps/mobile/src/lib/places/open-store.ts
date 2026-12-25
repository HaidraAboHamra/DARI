import { openDatabaseAsync } from 'expo-sqlite';
import { openOutbox, type Outbox } from './outbox';
import { openPlacesStore, type SqlDatabase } from './sqlite-store';
import type { PlacesStore } from './store';

let opened: Promise<{ places: PlacesStore; outbox: Outbox }> | null = null;

/** The phone's places database (one connection for the whole app). */
function database() {
  opened ??= openDatabaseAsync('dari-places.db').then(async (file) => {
    const db = file as unknown as SqlDatabase;
    // A sync writes on its own connection: wait for it instead of failing.
    await db.execAsync('PRAGMA busy_timeout = 5000');
    return { places: await openPlacesStore(db), outbox: await openOutbox(db) };
  });
  opened.catch(() => {
    opened = null;
  });
  return opened;
}

export const placesStore = async (): Promise<PlacesStore> => (await database()).places;
export const suggestionsOutbox = async (): Promise<Outbox> => (await database()).outbox;
