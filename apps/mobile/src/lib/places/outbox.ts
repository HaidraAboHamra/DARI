import type { CreateSuggestionInput } from '@dari/contracts';
import type { SqlDatabase } from './sqlite-store';

/** A suggestion waiting on the phone, or one the server refused for good. */
export interface OutboxItem {
  body: CreateSuggestionInput;
  /** Shown in the list: the place's name. */
  title: string;
  createdAt: string;
  /** Why the server refused it; null = still waiting to be sent. */
  error: string | null;
}

/** Phone → server. `source` = server and city, so a test build never sends to another server. */
export interface Outbox {
  add(item: Omit<OutboxItem, 'error'>, source: string): Promise<void>;
  list(source: string): Promise<OutboxItem[]>;
  remove(clientKey: string): Promise<void>;
  refuse(clientKey: string, error: string): Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS outbox (client_key TEXT PRIMARY KEY NOT NULL, source TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, error TEXT);
`;

export async function openOutbox(db: SqlDatabase): Promise<Outbox> {
  await db.execAsync(SCHEMA);
  return {
    async add({ body, title, createdAt }, source) {
      await db.runAsync('INSERT OR IGNORE INTO outbox (client_key, source, title, body, created_at) VALUES (?, ?, ?, ?, ?)', [body.clientKey, source, title, JSON.stringify(body), createdAt]);
    },
    async list(source) {
      const rows = await db.getAllAsync<{ title: string; body: string; created_at: string; error: string | null }>('SELECT title, body, created_at, error FROM outbox WHERE source = ? ORDER BY created_at, client_key', [source]);
      return rows.map((r) => ({ title: r.title, body: JSON.parse(r.body) as CreateSuggestionInput, createdAt: r.created_at, error: r.error }));
    },
    async remove(clientKey) {
      await db.runAsync('DELETE FROM outbox WHERE client_key = ?', [clientKey]);
    },
    async refuse(clientKey, error) {
      await db.runAsync('UPDATE outbox SET error = ? WHERE client_key = ?', [error, clientKey]);
    },
  };
}

/** What to do after a failed send: `later` keeps the rest too, `login` asks for a sign-in, `refused` is final. */
export type Failure = { kind: 'later' | 'login' } | { kind: 'refused'; message: string };
export interface FlushResult {
  sent: number;
  waiting: number;
  needsLogin: boolean;
}

/**
 * Sends what waits, oldest first. The server knows each suggestion by its `clientKey`, so one
 * whose answer was lost is sent again without being stored twice.
 */
export async function flushOutbox(outbox: Outbox, source: string, send: (body: CreateSuggestionInput) => Promise<unknown>, classify: (err: unknown) => Failure): Promise<FlushResult> {
  const waiting = (await outbox.list(source)).filter((i) => i.error === null);
  let sent = 0;
  let refused = 0;
  for (const { body } of waiting) {
    try {
      await send(body);
    } catch (err) {
      const failure = classify(err);
      if (failure.kind !== 'refused') return { sent, waiting: waiting.length - sent - refused, needsLogin: failure.kind === 'login' };
      await outbox.refuse(body.clientKey, failure.message);
      refused++;
      continue;
    }
    await outbox.remove(body.clientKey);
    sent++;
  }
  return { sent, waiting: 0, needsLogin: false };
}
