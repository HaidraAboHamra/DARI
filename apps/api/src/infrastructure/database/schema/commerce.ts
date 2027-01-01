import { sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, doublePrecision, index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { DELIVERY_OFFERS, ORDER_PAYMENTS, type OrderItemOption, type Place, type ProductOptionGroup, type VariantAttrs } from '@dari/contracts';
import { createdAt, pk, updatedAt } from './_shared';
import { businesses } from './directory';
import { courierCashModeEnum, deliveryPayerEnum, deliveryProviderEnum, deliveryStatusEnum, deliveryTypeEnum, fulfillmentEnum, orderStatusEnum } from './enums';
import { cities } from './geo';
import { users } from './identity';

export const products = pgTable(
  'products',
  {
    id: pk(),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text(),
    section: text(),
    price: integer().notNull(),
    /** The price before the offer, shown crossed out. */
    compareAt: integer(),
    imageUrl: text(),
    isAvailable: boolean().notNull().default(true),
    /** NULL = stock not tracked. Decremented atomically on order placement. */
    stock: integer(),
    sortOrder: integer().notNull().default(0),
    /** Customization groups (size, extras…); validated by the contracts schema. */
    options: jsonb().$type<ProductOptionGroup[]>().notNull().default([]),
    isFeatured: boolean().notNull().default(false),
    /** Size × colour child of another product (docs/RETAIL.md §3). A parent with children is never sold itself. */
    parentId: uuid().references((): AnyPgColumn => products.id, { onDelete: 'cascade' }),
    variant: jsonb().$type<VariantAttrs>(),
    searchText: text().notNull().default(''),
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.businessId, t.sortOrder),
    index().on(t.parentId),
    index('products_search_trgm_idx').using('gin', sql`${t.searchText} gin_trgm_ops`),
  ],
);

export const orderPaymentEnum = pgEnum('order_payment', ORDER_PAYMENTS);
export const deliveryOfferEnum = pgEnum('delivery_offer', DELIVERY_OFFERS);

export const orders = pgTable(
  'orders',
  {
    id: pk(),
    number: text().notNull().unique(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    businessId: uuid()
      .notNull()
      .references(() => businesses.id),
    customerId: uuid()
      .notNull()
      .references(() => users.id),
    status: orderStatusEnum().notNull().default('pending'),
    fulfillment: fulfillmentEnum().notNull(),
    subtotal: integer().notNull(),
    /** What the customer pays for delivery, what a courier earns for it, and the part the shop offers. */
    deliveryFee: integer().notNull().default(0),
    deliveryCost: integer().notNull().default(0),
    deliveryShopShare: integer().notNull().default(0),
    deliveryBy: deliveryProviderEnum().notNull().default('dari'),
    /** Why the customer paid less for it than its price. */
    deliveryOffer: deliveryOfferEnum(),
    discount: integer().notNull().default(0),
    /** The part of the discount Dari pays for. */
    platformDiscount: integer().notNull().default(0),
    couponId: uuid(),
    total: integer().notNull(),
    currency: text().notNull(),
    payment: orderPaymentEnum().notNull().default('cash'),
    /** Dari's commission, fixed when the order completes. */
    commission: integer().notNull().default(0),
    address: jsonb().$type<Place>(),
    notes: text(),
    /** Ordered ahead for this time. */
    scheduledFor: timestamp({ withTimezone: true }),
    idempotencyKey: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.customerId, t.id.desc()),
    index().on(t.businessId, t.status, t.id.desc()),
    index().on(t.cityId, t.createdAt),
    uniqueIndex('orders_idempotency_idx').on(t.customerId, t.idempotencyKey),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: pk(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id),
    /** Snapshots: an order must not change when the catalog changes. */
    name: text().notNull(),
    unitPrice: integer().notNull(),
    quantity: integer().notNull(),
    options: jsonb().$type<OrderItemOption[]>().notNull().default([]),
    note: text(),
  },
  (t) => [index().on(t.orderId), index().on(t.productId)],
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: pk(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    fromStatus: orderStatusEnum(),
    toStatus: orderStatusEnum().notNull(),
    actorId: uuid(),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.orderId)],
);

/** Generic delivery engine task (blueprint §6.1) — not tied to food. */
export const deliveryTasks = pgTable(
  'delivery_tasks',
  {
    id: pk(),
    cityId: uuid()
      .notNull()
      .references(() => cities.id),
    type: deliveryTypeEnum().notNull(),
    status: deliveryStatusEnum().notNull().default('requested'),
    /** The order's number, or this errand's own. */
    number: text().notNull(),
    provider: deliveryProviderEnum().notNull().default('dari'),
    orderId: uuid().references(() => orders.id),
    requesterId: uuid()
      .notNull()
      .references(() => users.id),
    courierId: uuid().references(() => users.id),
    pickup: jsonb().$type<Place>().notNull(),
    dropoff: jsonb().$type<Place>().notNull(),
    itemDescription: text(),
    notes: text(),
    /** What the delivery costs: the courier's earnings, and Dari's share of them. */
    fee: integer().notNull().default(0),
    commission: integer().notNull().default(0),
    payment: orderPaymentEnum().notNull().default('cash'),
    payer: deliveryPayerEnum().notNull().default('recipient'),
    /** How the courier handled cash when he took it: fixed then, whatever changes later. */
    cashMode: courierCashModeEnum(),
    /** What the shop is owed for an order's goods, and the cash the courier takes at the door. */
    goods: integer().notNull().default(0),
    collect: integer().notNull().default(0),
    /** «اشترِ لي»: the most the goods may cost, and what they did cost. */
    budget: integer(),
    receiptAmount: integer(),
    receiptUrl: text(),
    /** The receipt is above the budget and waits for the customer. */
    receiptPending: boolean().notNull().default(false),
    /** The requester's attempt key: a retried errand is the same errand. */
    key: text(),
    /** The receiver's four digits, and the public link to follow. */
    code: text().notNull(),
    trackToken: text().notNull(),
    distanceKm: real(),
    scheduledFor: timestamp({ withTimezone: true }),
    /** When the goods should be ready, and when the search for a courier starts. */
    readyAt: timestamp({ withTimezone: true }),
    dispatchAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Nobody near took it: any courier may from now on. */
    openedAt: timestamp({ withTimezone: true }),
    alertedAt: timestamp({ withTimezone: true }),
    assignedAt: timestamp({ withTimezone: true }),
    arrivedPickupAt: timestamp({ withTimezone: true }),
    pickedUpAt: timestamp({ withTimezone: true }),
    arrivedDropoffAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    /** The bearer's last position, whoever they work for. */
    courierLat: doublePrecision(),
    courierLng: doublePrecision(),
    courierSeenAt: timestamp({ withTimezone: true }),
    /** How the handover was proved: cash, code, photo, shop or staff. */
    handover: text(),
    proofUrl: text(),
    failReason: text(),
    cancelReason: text(),
    rating: integer(),
    ratingComment: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.cityId, t.status, t.id),
    index().on(t.requesterId, t.id.desc()),
    index().on(t.courierId, t.status),
    index('delivery_tasks_waiting_idx').on(t.dispatchAt).where(sql`${t.status} = 'requested'`),
    uniqueIndex().on(t.orderId),
    uniqueIndex().on(t.trackToken),
    uniqueIndex('delivery_tasks_key_idx').on(t.requesterId, t.key),
  ],
);
