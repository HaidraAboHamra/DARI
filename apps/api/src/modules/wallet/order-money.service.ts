import { Injectable, Logger } from '@nestjs/common';
import { type CommissionSettings, DEFAULT_COMMISSION_SETTINGS, orderCommission, orderCommissionBps, type Vertical } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { eq } from 'drizzle-orm';
import { AppError, ConflictError } from '../../common/errors/app-error';
import type { AuthUser } from '../../common/auth/auth-user';
import type { Transaction } from '../../infrastructure/database/database.module';
import { orders } from '../../infrastructure/database/schema';
import { AuditService } from '../platform/audit.service';
import { SettingsService } from '../platform/settings.service';
import { LedgerService } from './ledger.service';

export const COMMISSION_SETTINGS_KEY = 'commissions';

type OrderRow = Pick<typeof orders.$inferSelect, 'id' | 'number' | 'businessId' | 'customerId' | 'subtotal' | 'discount' | 'total' | 'payment'>;
const insufficient = (e: unknown) => e instanceof AppError && e.code === 'INSUFFICIENT_BALANCE';

/**
 * The money side of an order (docs/SUPER_APP.md §3). Wallet orders are paid into escrow when
 * placed, refunded if cancelled, and split on completion: the merchant's share to the business
 * wallet, Dari's commission to revenue. Cash orders owe the commission from the business wallet.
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

  /** Completed: Dari takes its commission; returns it (0 if it could not be recorded). */
  async settle(tx: Transaction, o: OrderRow, vertical: Vertical): Promise<number> {
    const s = await this.commissionSettings();
    const commission = orderCommission(o.subtotal, o.discount, orderCommissionBps(s, vertical, o.businessId));
    if (o.payment === 'wallet') {
      const lines = [
        { account: { system: 'escrow' as const }, amount: -o.total },
        { account: { business: o.businessId }, amount: o.total - commission, memo: `طلب ${o.number} (محفظة)` },
        ...(commission > 0 ? [{ account: { system: 'revenue' as const }, amount: commission, memo: `عمولة طلب ${o.number}` }] : []),
      ];
      await this.ledger.post(tx, { kind: 'payment', key: `order:${o.id}:settle`, ref: `order:${o.id}`, lines });
    } else if (commission > 0) {
      // Cash went to the merchant: the commission becomes a debt on the business wallet.
      const { creditLimit } = await this.ledger.balance(tx, { business: o.businessId });
      if (creditLimit < s.businessCreditLimit) await this.ledger.setCreditLimit(tx, { business: o.businessId }, s.businessCreditLimit);
      try {
        await tx.transaction((sp) =>
          this.ledger.post(sp, {
            kind: 'commission',
            key: `order:${o.id}:commission`,
            ref: `order:${o.id}`,
            lines: [
              { account: { business: o.businessId }, amount: -commission, memo: `عمولة داري · طلب ${o.number}` },
              { account: { system: 'revenue' }, amount: commission },
            ],
          }),
        );
      } catch (e) {
        if (!insufficient(e)) throw e;
        // Never block a delivered order on the books: flag it for finance instead.
        this.logger.warn(`Commission for order ${o.number} exceeds the business credit limit`);
        await this.audit.record(tx, { actorId: null, action: 'commission.unpaid', entityType: 'order', entityId: o.id, businessId: o.businessId, changes: { commission } });
        return 0;
      }
    }
    await tx.update(orders).set({ commission }).where(eq(orders.id, o.id));
    return commission;
  }
}
