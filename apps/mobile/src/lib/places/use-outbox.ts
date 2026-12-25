import type { CreateSuggestionInput } from '@dari/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { config } from '@/lib/config';
import { queryClient } from '@/lib/query';
import { suggestionsOutbox } from './open-store';
import { type Failure, flushOutbox, type FlushResult, type OutboxItem } from './outbox';

const KEY = ['places', 'outbox'];
const source = () => `${api.serverUrl}|${config.city}`;

function classify(err: unknown): Failure {
  if (!(err instanceof ApiError)) return { kind: 'later' };
  if (err.status === 401) return { kind: 'login' };
  // Busy, over today's limit, or down: all pass with time.
  if (err.status === 429 || err.status === 408 || err.status >= 500) return { kind: 'later' };
  return { kind: 'refused', message: err.message };
}

let running: Promise<FlushResult> | null = null;

/** Sends the waiting suggestions. One round at a time, whoever asks. */
export function sendOutbox(): Promise<FlushResult> {
  running ??= (async () => {
    try {
      return await flushOutbox(await suggestionsOutbox(), source(), (body) => api.post('/map/suggestions', body), classify);
    } finally {
      running = null;
      void queryClient.invalidateQueries({ queryKey: KEY });
    }
  })();
  return running;
}

/** Saves on the phone first, then tries to send: without internet nothing the person wrote is lost. */
export async function suggest(body: CreateSuggestionInput, title: string): Promise<'sent' | 'login' | 'waiting' | { refused: string }> {
  const outbox = await suggestionsOutbox();
  await outbox.add({ body, title, createdAt: new Date().toISOString() }, source());
  // A round already under way may have read the list before this one was added.
  if (running) await running.catch(() => undefined);
  const result = await sendOutbox();
  const mine = (await outbox.list(source())).find((i) => i.body.clientKey === body.clientKey);
  if (!mine) return 'sent';
  if (mine.error !== null) {
    await outbox.remove(body.clientKey);
    return { refused: mine.error };
  }
  return result.needsLogin ? 'login' : 'waiting';
}

export function useOutbox() {
  const { data } = useQuery({ queryKey: KEY, queryFn: async () => (await suggestionsOutbox()).list(source()), networkMode: 'always', staleTime: 0 });
  const discard = async (item: OutboxItem) => {
    await (await suggestionsOutbox()).remove(item.body.clientKey);
    await queryClient.invalidateQueries({ queryKey: KEY });
  };
  return { items: data ?? [], discard };
}

/** Mounted once: sends when someone is signed in, and each time the app comes back. */
export function useOutboxSender(userId: string | null): void {
  useEffect(() => {
    if (!userId) return;
    const send = () => void sendOutbox().catch(() => undefined);
    send();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') send();
    });
    return () => sub.remove();
  }, [userId]);
}
