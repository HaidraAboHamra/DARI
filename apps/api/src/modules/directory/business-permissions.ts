import type { BusinessRole } from '@dari/contracts';

/**
 * RBAC matrix for everything a member can do inside a business.
 * Keep this the only place that maps roles to capabilities.
 */
export const BUSINESS_PERMISSIONS = {
  'business.update': ['owner', 'manager'],
  'members.manage': ['owner'],
  'members.view': ['owner', 'manager'],
  'catalog.write': ['owner', 'manager', 'warehouse'],
  'orders.view': ['owner', 'manager', 'cashier', 'accountant', 'delivery', 'viewer'],
  'orders.manage': ['owner', 'manager', 'cashier'],
  'orders.dispatch': ['owner', 'manager', 'cashier', 'delivery'],
  'customers.view': ['owner', 'manager', 'marketing'],
  'jobs.write': ['owner', 'manager'],
  'analytics.view': ['owner', 'manager', 'accountant', 'marketing'],
  'bookings.manage': ['owner', 'manager', 'cashier'],
  'resources.write': ['owner', 'manager'],
  'services.respond': ['owner', 'manager', 'cashier', 'delivery'],
  'marketing.write': ['owner', 'manager', 'marketing'],
  'listings.write': ['owner', 'manager', 'marketing'],
  'events.manage': ['owner', 'manager', 'marketing', 'cashier'],
  /** See the plan, services and payments. */
  'billing.view': ['owner', 'manager', 'accountant'],
  /** Ask Dari to activate or renew a plan or add-on (money): the owner only. */
  'billing.manage': ['owner'],

  // ── Merchant ERP (docs/MERCHANT_ERP.md §6) ──
  /** Customers/suppliers and their balances. */
  'parties.view': ['owner', 'manager', 'cashier', 'accountant'],
  'parties.manage': ['owner', 'manager', 'accountant'],
  /** Receipts, payments, expenses and debts (money vouchers). */
  'vouchers.write': ['owner', 'manager', 'accountant'],
  'accounting.view': ['owner', 'manager', 'accountant'],
  /** Manual journal entries, chart of accounts, reversals, exchange rates. */
  'accounting.post': ['owner', 'accountant'],
  /** Lock a period: nothing can be posted on or before that date. */
  'accounting.close': ['owner', 'accountant'],
  'inventory.view': ['owner', 'manager', 'warehouse', 'accountant'],
  'inventory.write': ['owner', 'manager', 'warehouse'],
  'pos.sell': ['owner', 'manager', 'cashier'],
  /** Big discounts, refunds, voids, other people's shifts. */
  'pos.manage': ['owner', 'manager'],

  // ── Dine-in (docs/RESTAURANT.md) ──
  /** Open checks, take orders at the table, fire courses, mark served. */
  'dining.serve': ['owner', 'manager', 'cashier', 'waiter'],
  /** The kitchen display: see fired dishes of a station and bump them. */
  'dining.kitchen': ['owner', 'manager', 'cashier', 'waiter', 'kitchen'],
  /** Floor plan, stations, QR codes; void dishes already in the kitchen; cancel checks. */
  'dining.manage': ['owner', 'manager'],
} as const satisfies Record<string, readonly BusinessRole[]>;

export type BusinessPermission = keyof typeof BUSINESS_PERMISSIONS;

export function roleAllows(role: BusinessRole, permission: BusinessPermission): boolean {
  return (BUSINESS_PERMISSIONS[permission] as readonly BusinessRole[]).includes(role);
}
