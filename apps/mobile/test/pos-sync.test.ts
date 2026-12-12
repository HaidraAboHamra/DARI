import type { PosSaleInput, PosSyncResult } from '@dari/contracts';
import { describe, expect, it } from 'vitest';
import { drain, type PosTransport } from '../src/lib/pos/sync';
import { EMPTY_STATE, type PosQueueItem, type PosState } from '../src/lib/pos/types';

const sale = (id: string): PosQueueItem => ({ kind: 'sale', id, body: { id } as unknown as PosSaleInput });
const offline = new Error('network');
const classify = (err: unknown) =>
  err === offline ? { kind: 'offline' as const, code: 'OFFLINE', message: '' } : { kind: 'reject' as const, code: (err as { code: string }).code, message: 'refused' };

function server(results: (ids: string[]) => PosSyncResult[], fail?: (path: string) => unknown): PosTransport & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async post<T>(path: string, body: unknown) {
      calls.push(path);
      const err = fail?.(path);
      if (err) throw err;
      if (path.endsWith('/sync')) return results((body as { sales: { id: string }[] }).sales.map((s) => s.id)) as T;
      return { id: 'shift' } as T;
    },
  };
}

const state = (queue: PosQueueItem[]): PosState => ({ ...EMPTY_STATE, queue });

describe('POS offline queue', () => {
  it('replays open, sales and close in order and empties the queue', async () => {
    const t = server((ids) => ids.map((id, i) => ({ id, status: 'created', number: i + 1 })));
    const queue: PosQueueItem[] = [
      { kind: 'open', id: 's', body: { id: 's', registerId: 'r', opening: { SYP: 0, USD: 0 } } },
      sale('a'),
      sale('b'),
      { kind: 'close', id: 'c', shiftId: 's', body: { counted: { SYP: 0, USD: 0 }, closedAt: 'now' } },
    ];
    const r = await drain(state(queue), '/pos', t, classify);
    expect(t.calls).toEqual(['/pos/shifts', '/pos/sync', '/pos/shifts/s/close']);
    expect(r.state.queue).toEqual([]);
    expect(r.online).toBe(true);
  });

  it('keeps everything when offline, in the same order', async () => {
    const t = server(() => [], () => offline);
    const queue = [sale('a'), sale('b')];
    const r = await drain(state(queue), '/pos', t, classify);
    expect(r.state.queue).toEqual(queue);
    expect(r.online).toBe(false);
  });

  it('sets refused sales aside, keeps server hiccups for a retry', async () => {
    const t = server(() => [
      { id: 'a', status: 'duplicate', number: 7 },
      { id: 'b', status: 'failed', error: { code: 'VALIDATION_FAILED', message: 'bad' } },
      { id: 'c', status: 'failed', error: { code: 'INTERNAL', message: 'later' } },
    ]);
    const r = await drain(state([sale('a'), sale('b'), sale('c')]), '/pos', t, classify);
    expect(r.state.queue.map((q) => q.id)).toEqual(['c']);
    expect(r.state.failed.map((f) => [f.item.id, f.code])).toEqual([['b', 'VALIDATION_FAILED']]);
  });
});
