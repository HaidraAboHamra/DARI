import type { PlacesSync } from '@dari/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { placesStore } from './open-store';
import { syncPlaces } from './store';

let running: Promise<boolean> | null = null;

/** Brings the phone's copy up to date. False = offline (the copy on the phone stays as it was). */
export function refreshPlaces(): Promise<boolean> {
  running ??= (async () => {
    try {
      const fetchStep = (since: string | null) => api.get<PlacesSync>('/map/places', { city: config.city, since });
      await syncPlaces(await placesStore(), fetchStep, `${api.serverUrl}|${config.city}`);
      return true;
    } catch {
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Places straight from the phone, refreshed from the server on open and when the app returns. */
export function usePlaces() {
  const local = useQuery({ queryKey: ['places', 'local'], queryFn: async () => (await placesStore()).read(), networkMode: 'always' });
  const [syncing, setSyncing] = useState(false);
  const { refetch } = local;

  const [refresh] = useState(() => async () => {
    setSyncing(true);
    const ok = await refreshPlaces();
    if (ok) await refetch();
    setSyncing(false);
    return ok;
  });
  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { copy: local.data ?? null, syncing, refresh };
}
