import type { MerchantService } from './domain/merchant-services';
import type { CurrencyAmount, Party } from './types-erp';

/**
 * The owner's day at a glance. Each section is null when the business lacks the
 * service or the viewer lacks the permission for it.
 */
export interface MerchantToday {
  date: string;
  services: MerchantService[];
  /** Online orders placed today (not cancelled or rejected). */
  online: { orders: number; revenue: number; pending: number };
  /** Till sales today. */
  till: { netSales: number; invoices: number; grossProfit: number; flagged: number } | null;
  money: { cash: CurrencyAmount[]; receivable: number; payable: number; topDebtors: Party[] } | null;
  stock: {
    low: { id: string; name: string; qty: number; reorderLevel: number | null }[];
    lowCount: number;
    expiring: { productId: string; name: string; lot: string; expiresOn: string; qty: number }[];
    value: number;
  } | null;
  /** SYP per USD today, if set. */
  rate: number | null;
}
