import type { OrderPayment } from './domain/commissions';
import type { CourierCashMode, CourierStatus, CourierStep, CourierVehicle, DeliveryPayer, DeliveryProvider } from './domain/delivery';
import type { DeliveryStatus, DeliveryTaskType } from './enums';
import type { GeoPoint, Place } from './schemas/common';

/** Whoever brings it, as the customer sees them. */
export interface DeliveryCourier {
  id: string;
  name: string;
  /** Null on the public tracking page. */
  phone: string | null;
  photoUrl: string | null;
  vehicle: CourierVehicle | null;
  plate: string | null;
  rating: number | null;
  trips: number;
  location: GeoPoint | null;
  seenAt: string | null;
}

export interface DeliveryReceipt {
  amount: number;
  url: string | null;
  /** Above the agreed budget: the courier waits for the customer's answer. */
  pending: boolean;
}

/** One delivery: an order on its way, a parcel, or something to buy. */
export interface DeliveryTask {
  id: string;
  /** The order's number, or the errand's own. */
  number: string;
  type: DeliveryTaskType;
  status: DeliveryStatus;
  provider: DeliveryProvider;
  orderId: string | null;
  pickup: Place;
  dropoff: Place;
  itemDescription: string | null;
  notes: string | null;
  /** The delivery itself, without the goods. */
  fee: number;
  payment: OrderPayment;
  payer: DeliveryPayer;
  /** Cash to hand to the courier, goods included; 0 when it is paid from the wallet. */
  collect: number;
  budget: number | null;
  receipt: DeliveryReceipt | null;
  courierId: string | null;
  courier: DeliveryCourier | null;
  etaMinutes: number | null;
  scheduledFor: string | null;
  readyAt: string | null;
  assignedAt: string | null;
  arrivedPickupAt: string | null;
  pickedUpAt: string | null;
  arrivedDropoffAt: string | null;
  completedAt: string | null;
  needsCode: boolean;
  /** Only for whoever asked for the delivery: the four digits to give, and the link to share. */
  code?: string;
  trackToken?: string;
  rating: number | null;
  failReason: string | null;
  cancelReason: string | null;
  createdAt: string;
}

/** The same delivery through the courier's eyes. */
export interface CourierTask extends DeliveryTask {
  shop: { name: string; phone: string | null } | null;
  customer: { name: string; phone: string | null; verified: boolean };
  items: { name: string; quantity: number; details: string | null }[];
  /** Cash to hand to the shop at the counter. */
  payAtPickup: number;
  commission: number;
  /** What the courier keeps. */
  earn: number;
  distanceKm: number | null;
  nextSteps: CourierStep[];
}

export interface CourierOffer {
  id: string;
  type: DeliveryTaskType;
  title: string;
  pickup: Place;
  dropoff: Place;
  payment: OrderPayment;
  collect: number;
  payAtPickup: number;
  budget: number | null;
  earn: number;
  /** To the pickup, then from there to the door. */
  pickupKm: number | null;
  tripKm: number | null;
  readyAt: string | null;
  secondsLeft: number;
}

export interface CourierProfile {
  status: CourierStatus;
  note: string | null;
  vehicle: CourierVehicle;
  plate: string | null;
  photoUrl: string | null;
  online: boolean;
  rating: number | null;
  trips: number;
  cashMode: CourierCashMode;
  cashLimit: number;
  /** Negative: cash he still owes Dari. */
  balance: number;
  today: { trips: number; earned: number };
}

/** The courier's screen in one call. */
export interface CourierHome {
  courier: CourierProfile | null;
  offers: CourierOffer[];
  tasks: CourierTask[];
  /** Deliveries nobody near took: any courier may. */
  open: number;
}

export interface CourierStats {
  periodDays: number;
  delivered: number;
  failed: number;
  active: number;
  earnings: number;
  averageMinutes: number | null;
  successRate: number | null;
}

export interface AdminCourier extends Omit<CourierProfile, 'today'> {
  userId: string;
  name: string | null;
  phone: string;
  verified: boolean;
  active: number;
  location: GeoPoint | null;
  lastSeenAt: string | null;
  createdAt: string;
}

/** A delivery on the operations desk. */
export interface AdminDelivery extends DeliveryTask {
  shop: { id: string; name: string; phone: string | null } | null;
  customer: { id: string; name: string | null; phone: string };
  commission: number;
  /** How many couriers were asked so far. */
  asked: number;
  minutes: number;
}

export interface DeliveryMessage {
  id: string;
  mine: boolean;
  sender: string;
  body: string;
  photoUrl: string | null;
  createdAt: string;
}

/** What anyone with the link sees: no phone numbers and no street address. */
export interface DeliveryTrack {
  number: string;
  type: DeliveryTaskType;
  status: DeliveryStatus;
  provider: DeliveryProvider;
  shopName: string | null;
  courier: DeliveryCourier | null;
  pickup: GeoPoint | null;
  dropoff: GeoPoint | null;
  etaMinutes: number | null;
  readyAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
}

/** The delivery line on an order card. */
export interface OrderDelivery {
  id: string;
  status: DeliveryStatus;
  provider: DeliveryProvider;
  courierId: string | null;
  courierName: string | null;
  courierPhone: string | null;
  etaMinutes: number | null;
}

/** The price of an errand before asking for it. */
export interface ErrandQuote {
  fee: number;
  distanceKm: number | null;
  deliverable: boolean;
  maxKm: number;
  maxBudget: number;
  walletBalance: number;
  /** Couriers online near the pickup right now. */
  nearby: number;
}
