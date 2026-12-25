import type { Outbox, OutboxItem } from './outbox';
import type { PlacesCopy, PlacesStore } from './store';

/** Browser preview of the app: memory only (the website has its own offline mode). */
let copy: PlacesCopy = { layers: [], places: [], timeZone: 'Asia/Damascus', syncedAt: null };
const store: PlacesStore = {
  read: async () => copy,
  cursor: async () => null,
  apply: async (step, _source, at) => {
    copy = { layers: step.layers, places: step.places, timeZone: step.timeZone, syncedAt: at };
  },
};

export const placesStore = async (): Promise<PlacesStore> => store;

let items: (OutboxItem & { source: string })[] = [];
const outbox: Outbox = {
  add: async (item, source) => void items.push({ ...item, source, error: null }),
  list: async (source) => items.filter((i) => i.source === source),
  remove: async (key) => {
    items = items.filter((i) => i.body.clientKey !== key);
  },
  refuse: async (key, error) => {
    items = items.map((i) => (i.body.clientKey === key ? { ...i, error } : i));
  },
};
export const suggestionsOutbox = async (): Promise<Outbox> => outbox;
