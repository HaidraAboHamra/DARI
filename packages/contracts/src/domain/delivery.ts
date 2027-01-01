import type { OrderPayment } from './commissions';
import type { DeliveryStatus, DeliveryTaskType, Vertical } from '../enums';
import type { GeoPoint } from '../schemas/common';
import { ROAD_FACTOR, straightKm, UNKNOWN_TRIP_KM } from './delivery-pricing';

/**
 * Dari's delivery engine (docs/DELIVERY.md): couriers, automatic dispatch and who ends up
 * with which lira. Everything here is pure, so the API, the site and the app always agree.
 */

export const COURIER_STATUSES = ['pending', 'approved', 'suspended', 'rejected'] as const;
export type CourierStatus = (typeof COURIER_STATUSES)[number];
export const COURIER_STATUS_LABEL: Record<CourierStatus, string> = { pending: 'قيد المراجعة', approved: 'معتمد', suspended: 'موقوف', rejected: 'مرفوض' };

export const COURIER_VEHICLES = ['foot', 'bicycle', 'moto', 'car'] as const;
export type CourierVehicle = (typeof COURIER_VEHICLES)[number];
export const COURIER_VEHICLE_LABEL: Record<CourierVehicle, string> = { foot: 'سيراً', bicycle: 'دراجة هوائية', moto: 'دراجة نارية', car: 'سيارة' };
const SPEED_KMH: Record<CourierVehicle, number> = { foot: 4.5, bicycle: 12, moto: 24, car: 22 };

/** How a courier handles the cash of shop orders; the admin chooses for each one. */
export const COURIER_CASH_MODES = ['pay_on_pickup', 'carry_cash'] as const;
export type CourierCashMode = (typeof COURIER_CASH_MODES)[number];
export const COURIER_CASH_MODE_LABEL: Record<CourierCashMode, string> = {
  pay_on_pickup: 'يدفع للمحل عند الاستلام',
  carry_cash: 'يحمل النقد لداري ثم يسلّمه',
};

/** Who brings an order: a Dari courier, or the shop itself. */
export const DELIVERY_PROVIDERS = ['dari', 'shop'] as const;
export type DeliveryProvider = (typeof DELIVERY_PROVIDERS)[number];
export const DELIVERY_PROVIDER_LABEL: Record<DeliveryProvider, string> = { dari: 'مندوب داري', shop: 'مندوب المحل' };

/** Parcels paid in cash: where the courier takes the fee. */
export const DELIVERY_PAYERS = ['sender', 'recipient'] as const;
export type DeliveryPayer = (typeof DELIVERY_PAYERS)[number];
export const DELIVERY_PAYER_LABEL: Record<DeliveryPayer, string> = { sender: 'المرسِل عند الاستلام', recipient: 'المستلِم عند التسليم' };

export const OFFER_STATUSES = ['offered', 'accepted', 'declined', 'expired', 'withdrawn'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

/** What a courier reports, in order. */
export const COURIER_STEPS = ['arrived_pickup', 'picked_up', 'arrived_dropoff', 'delivered', 'failed'] as const;
export type CourierStep = (typeof COURIER_STEPS)[number];

export const DELIVERY_FAIL_REASONS = ['no_answer', 'wrong_address', 'refused', 'unavailable', 'closed', 'other'] as const;
export type DeliveryFailReason = (typeof DELIVERY_FAIL_REASONS)[number];
export const DELIVERY_FAIL_LABEL: Record<DeliveryFailReason, string> = {
  no_answer: 'لا أحد يرد',
  wrong_address: 'العنوان غير صحيح',
  refused: 'رفض الاستلام',
  unavailable: 'الغرض غير متوفر',
  closed: 'المكان مغلق',
  other: 'سبب آخر',
};
/** A courier waits this long at the door before reporting that nobody answers. */
export const NO_ANSWER_WAIT_MINUTES = 5;

export const COURIER_STEP_LABEL: Record<Exclude<CourierStep, 'failed'>, string> = {
  arrived_pickup: 'وصلت إلى مكان الاستلام',
  picked_up: 'استلمت الغرض',
  arrived_dropoff: 'وصلت إلى الزبون',
  delivered: 'سلّمت',
};
/** What can go wrong before the goods are in hand, and at the door. */
export const COURIER_FAIL_REASONS: Record<'assigned' | 'picked_up', readonly DeliveryFailReason[]> = {
  assigned: ['unavailable', 'closed', 'no_answer', 'other'],
  picked_up: ['no_answer', 'wrong_address', 'refused', 'other'],
};
/** The steps a courier may press now: nothing is taken before its bill is recorded and agreed. */
export function courierButtons(t: { type: DeliveryTaskType; status: DeliveryStatus; nextSteps: CourierStep[]; receipt: { pending: boolean } | null }): Exclude<CourierStep, 'failed'>[] {
  const unpaid = t.type === 'buy_for_me' && t.status === 'assigned' && (!t.receipt || t.receipt.pending);
  return t.nextSteps.filter((s): s is Exclude<CourierStep, 'failed'> => s !== 'failed' && !(s === 'picked_up' && unpaid));
}
/** One-tap messages between the two of them. */
export const DELIVERY_QUICK = {
  customer: ['أنا بانتظارك', 'اتصل بي عند الوصول', 'اترك الطلب عند الباب', 'الطابق الأرضي'],
  courier: ['وصلت', 'أنا في الطريق', 'أين أقرب معلم؟', 'الغرض غير متوفر، ما البديل؟'],
} as const;

/** «اطلب أي شيء»: what a customer can ask for besides an order from a shop's page. */
export const ERRAND_TYPES = ['buy_for_me', 'citizen_to_citizen', 'document'] as const satisfies readonly DeliveryTaskType[];
export type ErrandType = (typeof ERRAND_TYPES)[number];
/** A courier can buy from these for a customer, even when the shop takes no orders here. */
export const ERRAND_SHOPS: readonly Vertical[] = ['food', 'shopping', 'health'];
export const ERRAND_LABEL: Record<ErrandType, string> = { buy_for_me: 'اشترِ لي', citizen_to_citizen: 'وصّل غرضاً', document: 'وصّل أوراقاً' };
/** How each errand introduces itself, and what the form asks. */
export const ERRAND_TEXT: Record<ErrandType, { hint: string; ask: string; example: string }> = {
  buy_for_me: { hint: 'من أي محل', ask: 'ماذا نشتري لك؟', example: 'ربطتا خبز، كيلو بندورة، علبة حليب' },
  citizen_to_citizen: { hint: 'من باب إلى باب', ask: 'ما الغرض الذي ننقله؟', example: 'كيس ثياب، مفتاح، طبخة للأهل' },
  document: { hint: 'معاملة أو ظرف', ask: 'ما الأوراق؟', example: 'ظرف فيه معاملة من مكتب المحامي' },
};
export const ANY_SHOP = 'أي محل قريب';

export const DELIVERY_LIVE_STATUSES = ['requested', 'assigned', 'picked_up'] as const satisfies readonly DeliveryStatus[];
export const COURIER_ACTIVE_STATUSES = ['assigned', 'picked_up'] as const satisfies readonly DeliveryStatus[];
export const isLiveDelivery = (s: DeliveryStatus): boolean => (DELIVERY_LIVE_STATUSES as readonly DeliveryStatus[]).includes(s);

/** The four points of the customer's progress line, and where a delivery stands on it. */
export const DELIVERY_STAGE_LABEL = ['نبحث عن مندوب', 'يذهب للاستلام', 'في الطريق', 'وصل'] as const;
export const deliveryStage = (s: DeliveryStatus): number => ({ requested: 0, assigned: 1, picked_up: 2, failed: 2, delivered: 3, cancelled: 0 })[s];
/** A delivery asked for ahead stays quiet until this long before its time. */
const AHEAD_MS = 60 * 60_000;

/** The first line a customer reads while following a delivery. */
export function deliveryHeadline(
  t: { status: DeliveryStatus; type: DeliveryTaskType; provider: DeliveryProvider; etaMinutes: number | null; scheduledFor?: string | null; arrivedPickupAt?: string | null },
  now = Date.now(),
): string {
  const goods = t.type === 'merchant_to_citizen' ? 'طلبك' : t.type === 'buy_for_me' ? 'مشترياتك' : 'توصيلتك';
  switch (t.status) {
    case 'requested':
      if (t.scheduledFor && Date.parse(t.scheduledFor) - now > AHEAD_MS) return 'محجوزة لموعدها';
      return t.provider === 'shop' ? 'المحل يوصل طلبك بنفسه' : 'نبحث عن أقرب مندوب';
    case 'assigned':
      if (!t.arrivedPickupAt) return 'المندوب في طريقه للاستلام';
      return t.type === 'buy_for_me' ? 'المندوب يشتري لك الآن' : `المندوب يستلم ${goods} الآن`;
    case 'picked_up':
      return t.etaMinutes === 0 ? 'المندوب عند الباب' : `${goods} في الطريق`;
    case 'delivered':
      return 'تم التسليم';
    case 'cancelled':
      return 'أُلغيت التوصيلة';
    case 'failed':
      return 'لم يكتمل التسليم';
  }
}

export interface DeliverySettings {
  /** How long a courier has to answer an offer before it moves to the next one. */
  offerSeconds: number;
  /** The search circle around the pickup: one step wider every `stepSeconds`. */
  radiiKm: number[];
  stepSeconds: number;
  /** Tasks one courier may hold at the same time. */
  maxActive: number;
  /** Nobody took a task for this long: operations are told. */
  alertMinutes: number;
  /** Dari's share of the delivery fee (basis points). */
  commissionBps: number;
  /** The Dari cash a new courier may hold before handing it over. */
  cashLimit: number;
  /** «اشترِ لي»: the highest budget, and the highest for a customer who never completed a request. */
  maxBudget: number;
  newCustomerBudget: number;
  /** An order the shop leaves unanswered this long is cancelled and refunded. */
  unansweredMinutes: number;
}

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  offerSeconds: 30,
  radiiKm: [2, 4, 8, 15],
  stepSeconds: 30,
  maxActive: 2,
  alertMinutes: 4,
  commissionBps: 1000,
  cashLimit: 500_000,
  maxBudget: 1_000_000,
  newCustomerBudget: 200_000,
  unansweredMinutes: 20,
};

/** A courier whose phone has been silent this long gets no offers. */
export const COURIER_FRESH_SECONDS = 90;
/** The search starts this long before the goods are ready, so nobody waits for anybody. */
export const DISPATCH_LEAD_MINUTES = 10;
/** A courier who missed an offer may be asked again after this long; one who declined is not. */
export const OFFER_RETRY_SECONDS = 120;
/** One task in hand counts like this many kilometres when choosing the nearest courier. */
export const BUSY_PENALTY_KM = 1.5;
/** The tracking link works this long after the handover. */
export const TRACK_LINK_HOURS = 3;
/** Handing over at the shop's counter or at the door. */
const HANDOVER_MINUTES = 3;

export const roadKm = (a: GeoPoint, b: GeoPoint): number => Math.round(straightKm(a, b) * ROAD_FACTOR * 10) / 10;

export function travelMinutes(km: number, vehicle: CourierVehicle | null): number {
  return Math.max(1, Math.ceil((km / SPEED_KMH[vehicle ?? 'moto']) * 60));
}

export function dispatchRadius(ageSeconds: number, s: Pick<DeliverySettings, 'radiiKm' | 'stepSeconds'>): number {
  const step = Math.max(0, Math.floor(ageSeconds / s.stepSeconds));
  return s.radiiKm[Math.min(step, s.radiiKm.length - 1)]!;
}

export const courierCommission = (fee: number, bps: number): number => Math.round((fee * bps) / 10_000);

/** Cash on delivery proves itself; anything already paid, and anything private, needs the receiver's four digits. */
export const needsDeliveryCode = (t: { type: DeliveryTaskType; payment: OrderPayment }): boolean =>
  t.payment === 'wallet' || t.type === 'citizen_to_citizen' || t.type === 'document';

/** Minutes until the customer has it, from what is known now. Null once it is over. */
export function deliveryEta(t: {
  status: DeliveryStatus;
  readyAt: Date | null;
  pickup: GeoPoint | null;
  dropoff: GeoPoint | null;
  courier: { location: GeoPoint | null; vehicle: CourierVehicle | null } | null;
  arrivedAt: Date | null;
  now?: Date;
}): number | null {
  if (!isLiveDelivery(t.status)) return null;
  if (t.arrivedAt) return 0;
  const now = t.now ?? new Date();
  const vehicle = t.courier?.vehicle ?? null;
  const km = (a: GeoPoint | null | undefined, b: GeoPoint | null | undefined) => (a && b ? roadKm(a, b) : null);
  if (t.status === 'picked_up') return travelMinutes(km(t.courier?.location, t.dropoff) ?? km(t.pickup, t.dropoff) ?? UNKNOWN_TRIP_KM, vehicle);
  const ready = t.readyAt ? Math.max(0, Math.ceil((t.readyAt.getTime() - now.getTime()) / 60_000)) : 0;
  const reach = t.status === 'assigned' ? travelMinutes(km(t.courier?.location, t.pickup) ?? 1, vehicle) : 8;
  return Math.max(ready, reach) + HANDOVER_MINUTES + travelMinutes(km(t.pickup, t.dropoff) ?? UNKNOWN_TRIP_KM, vehicle);
}

// ── Money ────────────────────────────────────────────────────────────────────────────────────

/** An order's amounts, all in stored lira units. */
export interface OrderFigures {
  payment: OrderPayment;
  /** Goods before any discount. */
  subtotal: number;
  /** All discounts on the goods, and the part of them Dari pays for. */
  discount: number;
  platformDiscount: number;
  /** What the customer pays for delivery, what it really costs, and the part the shop pays. Dari pays the rest. */
  deliveryFee: number;
  deliveryCost: number;
  deliveryShopShare: number;
  /** subtotal − discount + deliveryFee */
  total: number;
  /** Dari's commission on the goods. */
  commission: number;
}

/** What each wallet gains (+) or loses (−) when an order completes. Always sums to zero. */
export interface MoneySplit {
  escrow: number;
  shop: number;
  courier: number;
  revenue: number;
  marketing: number;
}

/** What the shop is owed for the goods, before Dari's commission. */
export const shopGoods = (o: Pick<OrderFigures, 'subtotal' | 'discount' | 'platformDiscount'>): number => o.subtotal - (o.discount - o.platformDiscount);

/** The part of an order Dari pays for itself: city-wide offers and «داري بلس» deliveries. */
export const dariFunded = (o: Omit<OrderFigures, 'payment' | 'subtotal' | 'discount' | 'total' | 'commission'>): number =>
  o.platformDiscount + (o.deliveryCost - o.deliveryFee - o.deliveryShopShare);

/** What the shop keeps of a completed order, whichever way the money travelled. */
export const shopNet = (o: Omit<OrderFigures, 'payment'>, provider: DeliveryProvider): number =>
  provider === 'dari' ? shopGoods(o) - o.commission - o.deliveryShopShare : o.total + dariFunded(o) - o.commission;

/**
 * Who ends up with what. Cash never passes through the books: whoever holds it owes it.
 * - Delivered by the shop (or picked up): the shop collected everything, and owes the commission.
 * - Delivered by Dari: the shop gets its goods, the courier the delivery cost, each less Dari's share.
 *   With cash the courier either paid the shop at the counter, or owes Dari what he collected.
 */
export function orderSplit(o: OrderFigures, by: { provider: 'shop' } | { provider: 'dari'; cashMode: CourierCashMode; commission: number }): MoneySplit {
  const wallet = o.payment === 'wallet';
  const funded = dariFunded(o);
  const shop = shopNet(o, by.provider);
  if (by.provider === 'shop') return { escrow: wallet ? -o.total : 0, shop: wallet ? shop : shop - o.total, courier: 0, revenue: o.commission, marketing: -funded };
  const goods = shopGoods(o);
  const courier = o.deliveryCost - by.commission;
  const revenue = o.commission + by.commission;
  if (wallet) return { escrow: -o.total, shop, courier, revenue, marketing: -funded };
  if (by.cashMode === 'pay_on_pickup') return { escrow: 0, shop: shop - goods, courier: courier + goods - o.total, revenue, marketing: -funded };
  return { escrow: 0, shop, courier: courier - o.total, revenue, marketing: -funded };
}

export interface ErrandFigures {
  payment: OrderPayment;
  fee: number;
  /** Dari's share of the fee. */
  commission: number;
  /** «اشترِ لي»: what was held for the goods, and what they cost. */
  budget: number | null;
  spent: number | null;
}

/** A parcel or a purchase. In cash the customer pays the courier directly, who owes only Dari's share. */
export function errandSplit(t: ErrandFigures): { escrow: number; requester: number; courier: number; revenue: number } {
  if (t.payment === 'cash') return { escrow: 0, requester: 0, courier: 0 - t.commission, revenue: t.commission };
  const budget = t.budget ?? 0;
  const spent = t.spent ?? 0;
  return { escrow: -(t.fee + budget), requester: budget - spent, courier: spent + t.fee - t.commission, revenue: t.commission };
}

/** What a task adds to the courier's debt to Dari once delivered: the goods he was paid for, or only Dari's share. */
export const cashExposure = (t: { payment: OrderPayment; isOrder: boolean; collect: number; fee: number; commission: number }, mode: CourierCashMode): number =>
  t.payment !== 'cash' ? 0 : t.isOrder && mode === 'carry_cash' ? Math.max(0, t.collect - t.fee + t.commission) : t.commission;

/** Cash the courier hands to the shop at the counter. */
export const payAtPickup = (t: { payment: OrderPayment; isOrder: boolean; goods: number }, mode: CourierCashMode): number =>
  t.payment === 'cash' && t.isOrder && mode === 'pay_on_pickup' ? t.goods : 0;
