import { Injectable } from '@nestjs/common';
import type { WalletSystemAccount, WalletTxKind } from '@dari/contracts';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { ConflictError, ValidationError } from '../../common/errors/app-error';
import type { DbExecutor, Transaction } from '../../infrastructure/database/database.module';
import { walletAccounts, walletEntries, walletTxs } from '../../infrastructure/database/schema';

/** Which wallet a line moves: a person's, a business's, or one of Dari's own books. */
export type AccountRef = { user: string } | { business: string } | { system: WalletSystemAccount };

export interface PostLine {
  account: AccountRef;
  /** + credits the account, − debits it. */
  amount: number;
  /** What the owner reads in their history («من أحمد م.»). */
  memo?: string;
  /**
   * The debt already exists in real life (cash in someone's hand, a commission on a finished sale):
   * record it even past the account's limit instead of refusing.
   */
  force?: boolean;
}

export interface PostInput {
  kind: WalletTxKind;
  /** Idempotency key: one key, one transaction, however often the request is retried. */
  key: string;
  ref?: string;
  memo?: string;
  createdById?: string | null;
  lines: PostLine[];
}

export interface PostResult {
  txId: string;
  /** False when the key had already been posted (nothing moved this time). */
  posted: boolean;
  /** Balance after the transaction, per line, in line order. */
  balances: number[];
  /** Some forced line took its account past the limit. */
  overLimit: boolean;
}

type AccountRow = typeof walletAccounts.$inferSelect;

const keyOf = (ref: AccountRef): { ownerType: 'user' | 'business' | 'system'; ownerId: string | null; systemCode: string | null } =>
  'user' in ref
    ? { ownerType: 'user', ownerId: ref.user, systemCode: null }
    : 'business' in ref
      ? { ownerType: 'business', ownerId: ref.business, systemCode: null }
      : { ownerType: 'system', ownerId: null, systemCode: ref.system };

/**
 * The only writer of wallet balances (docs/SUPER_APP.md §1). Double entry: every transaction's
 * lines sum to zero, accounts are locked in id order (no deadlocks between concurrent posts),
 * and no non-system account may end below its credit limit, except by a forced line.
 */
@Injectable()
export class LedgerService {
  /** The account for an owner, created on first use. */
  async account(db: DbExecutor, ref: AccountRef): Promise<AccountRow> {
    const k = keyOf(ref);
    const where =
      k.ownerType === 'system' ? eq(walletAccounts.systemCode, k.systemCode!) : and(eq(walletAccounts.ownerType, k.ownerType), eq(walletAccounts.ownerId, k.ownerId!));
    const [found] = await db.select().from(walletAccounts).where(where);
    if (found) return found;
    await db.insert(walletAccounts).values(k).onConflictDoNothing();
    const [row] = await db.select().from(walletAccounts).where(where);
    return row!;
  }

  /** Current balance (0 for an owner who never had a wallet). */
  async balance(db: DbExecutor, ref: AccountRef): Promise<{ balance: number; creditLimit: number }> {
    const k = keyOf(ref);
    const where =
      k.ownerType === 'system' ? eq(walletAccounts.systemCode, k.systemCode!) : and(eq(walletAccounts.ownerType, k.ownerType), eq(walletAccounts.ownerId, k.ownerId!));
    const [row] = await db.select({ balance: walletAccounts.balance, creditLimit: walletAccounts.creditLimit }).from(walletAccounts).where(where);
    return row ?? { balance: 0, creditLimit: 0 };
  }

  async setCreditLimit(db: DbExecutor, ref: AccountRef, creditLimit: number): Promise<void> {
    const acc = await this.account(db, ref);
    if (creditLimit < acc.creditLimit && acc.balance < -creditLimit) throw new ConflictError('الرصيد الحالي أقل من الحد الجديد؛ سوِّ الرصيد أولاً', 'BELOW_LIMIT');
    await db.update(walletAccounts).set({ creditLimit, overdraft: Math.max(0, -creditLimit - acc.balance) }).where(eq(walletAccounts.id, acc.id));
  }

  /** Posts one balanced transaction. Must run inside the caller's database transaction. */
  async post(tx: Transaction, input: PostInput): Promise<PostResult> {
    if (input.lines.length < 2) throw new ValidationError('قيد غير متوازن');
    if (input.lines.some((l) => !Number.isSafeInteger(l.amount) || l.amount === 0)) throw new ValidationError('مبلغ غير صالح');
    if (input.lines.reduce((s, l) => s + l.amount, 0) !== 0) throw new ValidationError('قيد غير متوازن');

    const [txRow] = await tx
      .insert(walletTxs)
      .values({ kind: input.kind, key: input.key, ref: input.ref ?? null, memo: input.memo ?? null, createdById: input.createdById ?? null })
      .onConflictDoNothing()
      .returning({ id: walletTxs.id });
    if (!txRow) {
      // Already posted (a retry): report the original, move nothing.
      const [prev] = await tx.select({ id: walletTxs.id }).from(walletTxs).where(eq(walletTxs.key, input.key));
      const accounts = await Promise.all(input.lines.map((l) => this.balance(tx, l.account)));
      return { txId: prev!.id, posted: false, balances: accounts.map((a) => a.balance), overLimit: false };
    }

    const ids = await Promise.all(input.lines.map(async (l) => (await this.account(tx, l.account)).id));
    // Lock every touched account in a stable order.
    const locked = await tx
      .select()
      .from(walletAccounts)
      .where(inArray(walletAccounts.id, [...new Set(ids)]))
      .orderBy(walletAccounts.id)
      .for('update');
    const byId = new Map(locked.map((a) => [a.id, { ...a }]));

    const after: number[] = [];
    const before = new Map(locked.map((a) => [a.id, a.balance]));
    const forced = new Set<string>();
    for (const [i, line] of input.lines.entries()) {
      const acc = byId.get(ids[i]!)!;
      acc.balance += line.amount;
      after.push(acc.balance);
      if (line.force) forced.add(acc.id);
    }
    let overLimit = false;
    for (const acc of byId.values()) {
      if (acc.ownerType === 'system') continue;
      acc.overdraft = Math.max(0, -acc.creditLimit - acc.balance);
      if (!acc.overdraft) continue;
      // Past the limit: paying some of it back is always welcome; going further needs a forced line.
      const lower = acc.balance < before.get(acc.id)!;
      if (lower && !forced.has(acc.id)) throw new ConflictError('الرصيد غير كافٍ', 'INSUFFICIENT_BALANCE', { ownerType: acc.ownerType });
      overLimit ||= lower;
    }
    for (const acc of byId.values()) {
      await tx.update(walletAccounts).set({ balance: acc.balance, overdraft: acc.overdraft, updatedAt: sql`now()` }).where(eq(walletAccounts.id, acc.id));
    }
    await tx.insert(walletEntries).values(
      input.lines.map((l, i) => ({ txId: txRow.id, accountId: ids[i]!, amount: l.amount, balanceAfter: after[i]!, memo: l.memo ?? input.memo ?? null })),
    );
    return { txId: txRow.id, posted: true, balances: after, overLimit };
  }
}
