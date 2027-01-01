import { Injectable } from '@nestjs/common';
import { errandSplit } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { AppError, ConflictError } from '../../common/errors/app-error';
import type { Transaction } from '../../infrastructure/database/database.module';
import type { deliveryTasks } from '../../infrastructure/database/schema';
import { LedgerService, type PostLine } from './ledger.service';

type Errand = Pick<typeof deliveryTasks.$inferSelect, 'id' | 'number' | 'requesterId' | 'courierId' | 'payment' | 'fee' | 'commission' | 'budget' | 'receiptAmount'>;

/**
 * The money side of parcels and «اشترِ لي» (docs/DELIVERY.md). Wallet errands hold the fee and the
 * agreed budget when requested; what was not spent goes back at the handover. Cash errands are paid
 * to the courier directly, who owes only Dari's share.
 */
@Injectable()
export class ErrandMoneyService {
  constructor(private readonly ledger: LedgerService) {}

  /** Keeps `amount` of the requester's balance aside for this errand. */
  async hold(tx: Transaction, t: Errand, amount: number, step: string): Promise<void> {
    if (t.payment !== 'wallet' || amount <= 0) return;
    try {
      await this.ledger.post(tx, {
        kind: 'payment',
        key: `delivery:${t.id}:hold:${step}`,
        ref: `delivery:${t.id}`,
        createdById: t.requesterId,
        lines: [
          { account: { user: t.requesterId }, amount: -amount, memo: `حجز للتوصيلة ${t.number}` },
          { account: { system: 'escrow' }, amount },
        ],
      });
    } catch (e) {
      if (!(e instanceof AppError) || e.code !== 'INSUFFICIENT_BALANCE') throw e;
      const { balance } = await this.ledger.balance(tx, { user: t.requesterId });
      throw new ConflictError(`رصيد محفظتك ${money(balance)} لا يكفي (${money(amount)})`, 'INSUFFICIENT_BALANCE');
    }
  }

  /** Nothing was delivered: all that was held goes back. */
  async refund(tx: Transaction, t: Errand): Promise<void> {
    const held = t.fee + (t.budget ?? 0);
    if (t.payment !== 'wallet' || held <= 0) return;
    await this.ledger.post(tx, {
      kind: 'refund',
      key: `delivery:${t.id}:refund`,
      ref: `delivery:${t.id}`,
      lines: [
        { account: { system: 'escrow' }, amount: -held },
        { account: { user: t.requesterId }, amount: held, memo: `استرجاع التوصيلة ${t.number}` },
      ],
    });
  }

  async settle(tx: Transaction, t: Errand): Promise<void> {
    const split = errandSplit({ payment: t.payment, fee: t.fee, commission: t.commission, budget: t.budget, spent: t.receiptAmount });
    const lines: PostLine[] = [
      { account: { system: 'escrow' as const }, amount: split.escrow },
      { account: { user: t.courierId! }, amount: split.courier, memo: `توصيلة ${t.number}`, force: true },
      { account: { user: t.requesterId }, amount: split.requester, memo: `باقي الشراء · ${t.number}` },
      { account: { system: 'revenue' as const }, amount: split.revenue, memo: `حصة داري · ${t.number}` },
    ].filter((l) => l.amount !== 0);
    if (!lines.length) return;
    await this.ledger.post(tx, { kind: t.payment === 'wallet' ? 'payment' : 'commission', key: `delivery:${t.id}:settle`, ref: `delivery:${t.id}`, lines });
  }

  /** The courier made the trip for nothing: Dari pays it from its own account. */
  async payTrip(tx: Transaction, t: Errand, staffId: string): Promise<void> {
    const amount = t.fee - t.commission;
    if (!t.courierId || amount <= 0) return;
    await this.ledger.post(tx, {
      kind: 'adjustment',
      key: `delivery:${t.id}:trip`,
      ref: `delivery:${t.id}`,
      createdById: staffId,
      lines: [
        { account: { system: 'adjustments' }, amount: -amount },
        { account: { user: t.courierId }, amount, memo: `أجرة مشوار لم يكتمل · ${t.number}` },
      ],
    });
  }

  /** The courier handed over the cash he was holding for Dari. */
  async handOver(tx: Transaction, courierId: string, amount: number, key: string, staffId: string): Promise<number> {
    const posted = await this.ledger.post(tx, {
      kind: 'cash_in',
      key: `courier:${courierId}:cash:${key}`,
      createdById: staffId,
      lines: [
        { account: { user: courierId }, amount, memo: 'تسليم نقد إلى داري' },
        { account: { system: 'cash_in' }, amount: -amount },
      ],
    });
    return posted.balances[0]!;
  }
}
