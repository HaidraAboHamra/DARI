import { DatabaseSync } from 'node:sqlite';
import type { CreateSuggestionInput } from '@dari/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { type Failure, flushOutbox, openOutbox, type Outbox } from '../src/lib/places/outbox';
import type { SqlDatabase } from '../src/lib/places/sqlite-store';

function memoryDatabase(): SqlDatabase {
  const db = new DatabaseSync(':memory:');
  return {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params) => db.prepare(sql).run(...params),
    getAllAsync: async <T,>(sql: string, params: (string | number | null)[] = []) => db.prepare(sql).all(...params) as T[],
    withExclusiveTransactionAsync: () => Promise.reject(new Error('unused')),
  };
}

const body = (clientKey: string): CreateSuggestionInput => ({ clientKey, kind: 'correction', placeId: 'p', proposal: {}, photos: [], note: 'خطأ', gone: false });

describe('suggestions waiting on the phone', () => {
  let outbox: Outbox;
  beforeEach(async () => {
    outbox = await openOutbox(memoryDatabase());
    for (const k of ['a', 'b', 'c']) await outbox.add({ body: body(k), title: k, createdAt: `2026-12-26T10:00:0${k.charCodeAt(0) - 97}Z` }, 'S');
  });
  const keys = async () => (await outbox.list('S')).map((i) => i.body.clientKey);
  const flush = (send: (b: CreateSuggestionInput) => Promise<unknown>, failure: Failure = { kind: 'later' }) => flushOutbox(outbox, 'S', send, () => failure);

  it('sends oldest first and clears what arrived', async () => {
    const got: string[] = [];
    expect(await flush(async (b) => got.push(b.clientKey))).toEqual({ sent: 3, waiting: 0, needsLogin: false });
    expect(got).toEqual(['a', 'b', 'c']);
    expect(await keys()).toEqual([]);
  });

  it('keeps the rest when the connection drops, then sends it with the same key', async () => {
    let online = true;
    const got: string[] = [];
    const send = async (b: CreateSuggestionInput) => {
      if (!online) throw new Error('offline');
      got.push(b.clientKey);
      online = false;
    };
    expect(await flush(send)).toEqual({ sent: 1, waiting: 2, needsLogin: false });
    expect(await keys()).toEqual(['b', 'c']);
    expect(await flushOutbox(outbox, 'S', async (b) => got.push(b.clientKey), () => ({ kind: 'later' }))).toMatchObject({ sent: 2 });
    expect(got).toEqual(['a', 'b', 'c']);
  });

  it('asks for a sign-in and keeps everything', async () => {
    expect(await flush(() => Promise.reject(new Error('401')), { kind: 'login' })).toEqual({ sent: 0, waiting: 3, needsLogin: true });
    expect(await keys()).toHaveLength(3);
  });

  it('sets a refused one aside with the reason, sends the others, and never retries it', async () => {
    const tried: string[] = [];
    const send = async (b: CreateSuggestionInput) => {
      tried.push(b.clientKey);
      if (b.clientKey === 'b') throw new Error('400');
    };
    expect(await flush(send, { kind: 'refused', message: 'المكان غير موجود' })).toEqual({ sent: 2, waiting: 0, needsLogin: false });
    await flush(send);
    expect(tried).toEqual(['a', 'b', 'c']);
    expect((await outbox.list('S')).map((i) => [i.title, i.error])).toEqual([['b', 'المكان غير موجود']]);
  });

  it('never sends to another server, and stores the same key once', async () => {
    await outbox.add({ body: body('a'), title: 'again', createdAt: '2026-12-26T11:00:00Z' }, 'S');
    expect(await keys()).toEqual(['a', 'b', 'c']);
    expect(await outbox.list('T')).toEqual([]);
  });
});
