import { Injectable, Logger } from '@nestjs/common';
import { type CommissionSettings, type CourierCashMode, DEFAULT_COMMISSION_SETTINGS, orderCommission, orderCommissionBps, orderSplit, type Vertical } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { eq } from 'drizzle-orm';
import { AppError, ConflictError } from '../../common/errors/app-error';
import type { AuthUser } from '../../common/auth/auth-user';
import type { Transaction } from '../../infrastructure/database/database.module';
import { orders } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService, type PostLine } from './ledger.service';

export const COMMISSION_SETTINGS_KEY = 'commissions';

type OrderRow = Pick<
  typeof orders.$inferSelect,
  'id' | 'number' | 'businessId' | 'customerId' | 'subtotal' | 'discount' | 'platformDiscount' | 'deliveryFee' | 'deliveryCost' | 'deliveryShopShare' | 'total' | 'payment'
>;
/** Who brought the order: it decides whose wallet the money lands in. */
export type Bearer = { provider: 'shop' } | { provider: 'dari'; courierId: string; cashMode: CourierCashMode; commission: number };
const insufficient = (e: unknown) => e instanceof AppError && e.code === 'INSUFFICIENT_BALANCE';

/**
 * The money side of an order (docs/SUPER_APP.md §3). Wallet orders are paid into escrow when
 * placed, refunded if cancelled, and split on completion between the shop, the courier who
 * brought it, and Dari. Cash never enters the books: whoever holds it owes it.
 */
@Injectable()
export class OrderMoneyService {
  private readonly logger = new Logger(OrderMoneyService.name);

  constructor(
    private readonly ledger: LedgerService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  commissionSettings(): Promise<CommissionSettings> {
    return this.settings.get(COMMISSION_SETTINGS_KEY, DEFAULT_COMMISSION_SETTINGS);
  }

  saveCommissionSettings(staff: AuthUser, value: CommissionSettings): Promise<CommissionSettings> {
    return this.settings.set(COMMISSION_SETTINGS_KEY, value, staff.id);
  }

  /** Customer pays a wallet order now; the money waits in escrow. */
  async pay(tx: Transaction, o: OrderRow): Promise<void> {
    if (o.payment !== 'wallet') return;
    try {
      await this.ledger.post(tx, {
        kind: 'payment',
        key: `order:${o.id}:pay`,
        ref: `order:${o.id}`,
        createdById: o.customerId,
        lines: [
          { account: { user: o.customerId }, amount: -o.total, memo: `طلب ${o.number}` },
          { account: { system: 'escrow' }, amount: o.total },
        ],
      });
    } catch (e) {
      if (insufficient(e)) {
        const { balance } = await this.ledger.balance(tx, { user: o.customerId });
        throw new ConflictError(`رصيد محفظتك ${money(balance)} لا يكفي لطلب بقيمة ${money(o.total)}`, 'INSUFFICIENT_BALANCE');
      }
      throw e;
    }
  }

  /** Cancelled or rejected: a wallet order's money goes back to the customer. */
  async refund(tx: Transaction, o: OrderRow): Promise<void> {
    if (o.payment !== 'wallet') return;
    await this.ledger.post(tx, {
      kind: 'refund',
      key: `order:${o.id}:refund`,
      ref: `order:${o.id}`,
      lines: [
        { account: { system: 'escrow' }, amount: -o.total },
        { account: { user: o.customerId }, amount: o.total, memo: `استرجاع طلب ${o.number}` },
      ],
    });
  }

  /**
   * Completed: everyone gets their part in one balanced entry (domain/delivery `orderSplit`).
   * What is owed in real life is always recorded, even past a shop's limit: finance is told.
   */
  async settle(tx: Transaction, o: OrderRow, vertical: Vertical, by: Bearer): Promise<number> {
    const s = await this.commissionSettings();
    const commission = orderCommission(o.subtotal, o.discount - o.platformDiscount, orderCommissionBps(s, vertical, o.businessId));
    const split = orderSplit({ ...o, commission }, by);
    const shop = { business: o.businessId };
    if (split.shop < 0) {
      const { creditLimit } = await this.ledger.balance(tx, shop);
      if (creditLimit < s.businessCreditLimit) await this.ledger.setCreditLimit(tx, shop, s.businessCreditLimit);
    }
    const wallet = o.payment === 'wallet';
    const lines: PostLine[] = [
      { account: shop, amount: split.shop, memo: split.shop < 0 ? `عمولة داري · طلب ${o.number}` : wallet ? `طلب ${o.number} (محفظة)` : `طلب ${o.number} (النقد مع المندوب)`, force: true },
      { account: { system: 'escrow' }, amount: split.escrow },
      ...(by.provider === 'dari' ? [{ account: { user: by.courierId }, amount: split.courier, memo: `توصيل الطلب ${o.number}`, force: true }] : []),
      { account: { system: 'revenue' }, amount: split.revenue, memo: `عمولة طلب ${o.number}` },
      { account: { system: 'marketing' }, amount: split.marketing, memo: `عرض داري · طلب ${o.number}` },
    ];
    const moving = lines.filter((l) => l.amount !== 0);
    if (moving.length) {
      const posted = await this.ledger.post(tx, {
        kind: wallet ? 'payment' : 'commission',
        key: `order:${o.id}:${wallet ? 'settle' : 'commission'}`,
        ref: `order:${o.id}`,
        lines: moving,
      });
      if (split.shop < 0 && posted.balances[0]! < -s.businessCreditLimit) {
        this.logger.warn(`The shop of order ${o.number} owes more than its limit`);
        await this.audit.record(tx, { actorId: null, action: 'commission.unpaid', entityType: 'order', entityId: o.id, businessId: o.businessId, changes: { commission, owed: -posted.balances[0]! } });
      }
    }
    await tx.update(orders).set({ commission }).where(eq(orders.id, o.id));
    return commission;
  }
}
