import type { ScaleSettings } from './domain/retail';
import type { ErpCurrency } from './domain/erp';
import type { StockUnit } from './domain/inventory';
import type { PosPaymentMethod, PosSaleFlag, PosSaleKind, PosShiftStatus, PosSyncStatus } from './domain/pos';

/** Money per currency in minor units (SYP, USD cents). */
export type CashBox = Record<ErpCurrency, number>;

export interface PosRegister {
  id: string;
  name: string;
  warehouse: { id: string; name: string };
  isActive: boolean;
  openShift: { id: string; openedAt: string; cashier: string } | null;
}

export interface PosShift {
  id: string;
  register: { id: string; name: string };
  status: PosShiftStatus;
  openedAt: string;
  openedBy: { id: string; name: string | null };
  closedAt: string | null;
  closedBy: { id: string; name: string | null } | null;
  opening: CashBox;
  /** Opening + net cash taken in this shift (live while open). */
  expected: CashBox;
  counted: CashBox | null;
  /** counted − expected; < 0 is a shortage. */
  difference: CashBox | null;
  sales: number;
  returns: number;
  /** SYP, sales minus returns. */
  netSales: number;
  byMethod: { method: PosPaymentMethod; currency: ErpCurrency; amount: number }[];
  note: string | null;
}

export interface PosSaleLine {
  product: { id: string; name: string };
  qty: number;
  unitPrice: number;
  discount: number;
  total: number;
  /** Moving-average cost at sale time (SYP/unit). */
  unitCost: number;
}

export interface PosSale {
  id: string;
  number: number;
  kind: PosSaleKind;
  receiptNo: string | null;
  register: { id: string; name: string };
  shiftId: string;
  returnOf: { id: string; number: number } | null;
  soldAt: string;
  date: string;
  cashier: { id: string; name: string | null };
  party: { id: string; name: string } | null;
  rate: number | null;
  subtotal: number;
  discount: number;
  /** SYP. */
  total: number;
  payments: { method: PosPaymentMethod; currency: ErpCurrency; amount: number }[];
  /** SYP handed back. */
  change: number;
  cost: number;
  flags: PosSaleFlag[];
  note: string | null;
  voidedAt: string | null;
  lines: PosSaleLine[];
}

export interface PosSyncResult {
  id: string;
  status: PosSyncStatus;
  number?: number;
  flags?: PosSaleFlag[];
  error?: { code: string; message: string };
}

/** Everything a cashier device needs to sell offline. */
export interface PosCatalog {
  business: { id: string; name: string; phone: string | null; address: string | null };
  register: PosRegister;
  rate: { USD: number | null; date: string | null };
  products: {
    id: string;
    name: string;
    section: string | null;
    price: number;
    priceUsd: number | null;
    barcodes: string[];
    sku: string | null;
    unit: StockUnit;
    soldByWeight: boolean;
    qty: number | null;
    imageUrl: string | null;
    plu: string | null;
    genericName: string | null;
    rxOnly: boolean;
    /** Earliest expiry of the lots in this register's warehouse (warn before selling). */
    expiry: string | null;
  }[];
  /** How this shop's scale labels read (null: no scale). */
  scale: ScaleSettings | null;
  customers: { id: string; name: string; phone: string | null; balance: number; creditLimit: number | null }[];
  permissions: { returns: boolean; credit: boolean };
  generatedAt: string;
}

export interface PosDaySummary {
  date: string;
  sales: number;
  returns: number;
  netSales: number;
  discounts: number;
  cost: number;
  grossProfit: number;
  invoices: number;
  byMethod: { method: PosPaymentMethod; currency: ErpCurrency; amount: number }[];
  topItems: { productId: string; name: string; qty: number; total: number }[];
  flagged: number;
}
