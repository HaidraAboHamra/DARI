import type { ExpiryBucket, ScaleSettings } from './domain/retail';
import type { ErpCurrency } from './domain/erp';
import type { StockMoveKind, StockUnit } from './domain/inventory';

export interface Warehouse {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface InventoryItem {
  product: { id: string; name: string; price: number; imageUrl: string | null; section: string | null; isAvailable: boolean };
  sku: string | null;
  barcodes: string[];
  unit: StockUnit;
  soldByWeight: boolean;
  /** USD cents when the item is priced in dollars. */
  priceUsd: number | null;
  reorderLevel: number | null;
  trackBatches: boolean;
  /** Moving average cost per unit, SYP. */
  avgCost: number;
  qty: number;
  levels: { warehouseId: string; warehouse: string; qty: number }[];
  /** qty × avgCost. */
  value: number;
  low: boolean;
  /** Scale item code (PLU). */
  plu: string | null;
  genericName: string | null;
  rxOnly: boolean;
  /** Earliest expiry among lots still in stock. */
  nextExpiry: string | null;
  /** Ingredients consumed when this item sells (restaurants). */
  recipe: { productId: string; name: string; qty: number }[];
}

export interface StockMove {
  id: string;
  date: string;
  kind: StockMoveKind;
  product: { id: string; name: string };
  warehouse: { id: string; name: string };
  qty: number;
  unitCost: number;
  value: number;
  lot: string | null;
  docType: string | null;
  docId: string | null;
  note: string | null;
  createdAt: string;
}

export interface StockBatch {
  id: string;
  product: { id: string; name: string };
  warehouse: { id: string; name: string };
  lot: string;
  expiresOn: string | null;
  qty: number;
  daysLeft: number | null;
}

export interface PurchaseInvoice {
  id: string;
  number: number;
  date: string;
  supplier: { id: string; name: string };
  warehouse: { id: string; name: string };
  currency: ErpCurrency;
  rate: number;
  subtotal: number;
  discount: number;
  total: number;
  baseTotal: number;
  paid: number;
  supplierRef: string | null;
  note: string | null;
  voidedAt: string | null;
  lines: { product: { id: string; name: string }; qty: number; unitPrice: number; lineTotal: number; lot: string | null; expiresOn: string | null }[];
  createdAt: string;
}

export interface InventorySummary {
  items: number;
  value: number;
  low: number;
  expiringSoon: number;
  negative: number;
}

export interface RetailSettings {
  scale: ScaleSettings;
}

/** Lots grouped by how soon they expire, valued at cost (pharmacy dashboard). */
export interface ExpiryReport {
  today: string;
  buckets: { bucket: ExpiryBucket; lots: number; qty: number; value: number }[];
  lots: (StockBatch & { bucket: ExpiryBucket; value: number; genericName: string | null })[];
}
