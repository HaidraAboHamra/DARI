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
