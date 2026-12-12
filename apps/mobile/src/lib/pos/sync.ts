import type { PosShift, PosSyncResult } from '@dari/contracts';
import type { PosFailure, PosQueueItem, PosState } from './types';

export interface PosTransport {
  post<T>(path: string, body: unknown): Promise<T>;
}

/**
 * How an error from the server should be treated:
 * - `offline`: no connection; stop and keep everything for later.
 * - `retry`: the server hiccuped (5xx); stop and keep the item.
 * - `reject`: the server refused this item for good; set it aside for the manager.
 */
export type ErrorKind = 'offline' | 'retry' | 'reject';
export type Classify = (err: unknown) => { kind: ErrorKind; code: string; message: string };

const BATCH = 100;

export interface DrainResult {
  state: PosState;
  online: boolean;
  /** Z report from a shift closed during this run. */
  closed: PosShift | null;
}

/**
 * Replays the queue in order: shift opening, sales in batches, shift closing. Stops at
 * the first connection problem, so nothing is ever sent out of order. Sales the server
 * stored (or had already stored) leave the queue and pick up their server number.
 */
export async function drain(state: PosState, base: string, transport: PosTransport, classify: Classify, now = () => new Date().toISOString()): Promise<DrainResult> {
  let queue = [...state.queue];
  const failed: PosFailure[] = [...state.failed];
  const recent = state.recent.map((r) => ({ ...r }));
  let closed: PosShift | null = null;
  let online = true;

  const reject = (item: PosQueueItem, code: string, message: string) => failed.push({ item, code, message, at: now() });

  while (queue.length) {
    const head = queue[0]!;
    try {
      if (head.kind === 'open') {
        await transport.post(`${base}/shifts`, head.body);
        queue = queue.slice(1);
      } else if (head.kind === 'close') {
        closed = await transport.post<PosShift>(`${base}/shifts/${head.shiftId}/close`, head.body);
        queue = queue.slice(1);
      } else {
        const batch: Extract<PosQueueItem, { kind: 'sale' }>[] = [];
        for (const item of queue) {
          if (item.kind !== 'sale' || batch.length >= BATCH) break;
          batch.push(item);
        }
        const results = await transport.post<PosSyncResult[]>(`${base}/sync`, { sales: batch.map((b) => b.body) });
        const byId = new Map(results.map((r) => [r.id, r]));
        let stop = false;
        const keep: PosQueueItem[] = [];
        for (const item of batch) {
          const r = byId.get(item.id);
          if (!r || (r.status === 'failed' && r.error?.code === 'INTERNAL')) {
            keep.push(item);
            stop = true;
          } else if (r.status === 'failed') {
            reject(item, r.error?.code ?? 'FAILED', r.error?.message ?? 'رفض الخادم الفاتورة');
          } else {
            const local = recent.find((x) => x.body.id === item.id);
            if (local) {
              local.number = r.number ?? null;
              local.flags = r.flags ?? [];
            }
          }
        }
        queue = [...keep, ...queue.slice(batch.length)];
        if (stop) break;
      }
    } catch (err) {
      const e = classify(err);
      if (e.kind === 'reject') {
        reject(head, e.code, e.message);
        queue = queue.slice(1);
        continue;
      }
      online = e.kind !== 'offline';
      break;
    }
  }

  return { state: { ...state, queue, failed, recent, lastSyncAt: online ? now() : state.lastSyncAt }, online, closed };
}
