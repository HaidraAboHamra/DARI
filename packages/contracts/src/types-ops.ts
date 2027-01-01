import type { CourierVehicle } from './domain/delivery';
import type { AdminOrderFilter } from './domain/ops';
import type { SupportCategory, SupportPriority, SupportStatus } from './domain/support';
import type { FulfillmentType, OrderStatus, PlatformRole, Vertical } from './enums';

/** One period's headline numbers on the executive dashboard. Money is in SYP. */
export interface ExecutiveKpis {
  /** Value of completed orders. */
  gmv: number;
  /** Dari's own income: order and ride commissions plus merchant subscriptions. */
  revenue: { orders: number; rides: number; subscriptions: number; total: number };
  orders: number;
  completed: number;
  cancelled: number;
  /** Average completed order value. */
  aov: number;
  /** From placing to delivery, completed delivery orders only. */
  avgDeliveryMinutes: number | null;
  rides: number;
  ridesCompleted: number;
  ridesCancelled: number;
  /** Fares of completed rides. */
  rideGmv: number;
  newCustomers: number;
  /** Customers who completed at least one order or ride. */
  activeCustomers: number;
  /** Share of active customers who came back more than once (0–1). */
  repeatRate: number;
  activeMerchants: number;
}

export interface ExecutiveOverview {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  current: ExecutiveKpis;
  previous: ExecutiveKpis;
  series: { day: string; orders: number; gmv: number; rides: number; revenue: number }[];
  byVertical: { vertical: Vertical; orders: number; gmv: number }[];
  topMerchants: { id: string; name: string; slug: string; orders: number; gmv: number; commission: number }[];
  topDrivers: { id: string; name: string | null; phone: string; rides: number; fares: number; rating: number | null }[];
  cancellations: { reason: string; count: number }[];
  /** Live state, only when the period ends today. */
  now: { driversOnline: number; ridesActive: number; ordersActive: number } | null;
}

export interface LivePoint {
  lat: number;
  lng: number;
  text: string;
}

export interface LiveDriver {
  id: string;
  name: string | null;
  phone: string;
  vehicleType: string;
  plate: string;
  lat: number;
  lng: number;
  busy: boolean;
  lastSeenAt: string;
}

export interface LiveRide {
  id: string;
  status: string;
  vehicleType: string;
  rider: string;
  driver: string | null;
  driverId: string | null;
  pickup: LivePoint;
  dropoff: LivePoint;
  fare: number;
  sos: boolean;
  minutes: number;
}

/** A courier who is online right now, or carrying something. */
export interface LiveCourier {
  id: string;
  name: string | null;
  phone: string;
  vehicle: CourierVehicle;
  lat: number;
  lng: number;
  /** Deliveries in hand. */
  active: number;
  lastSeenAt: string;
}

export interface LiveDelivery {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  /** The order's number, or the errand's own. */
  number: string;
  /** Minutes since the search for a courier began; null when nobody is being looked for. */
  waiting: number | null;
  status: string;
  business: string | null;
  courier: string | null;
  pickup: LivePoint | null;
  dropoff: LivePoint | null;
  minutes: number;
  delayed: boolean;
}

export interface LiveAlert {
  kind: 'sos' | 'delayed' | 'pending' | 'unassigned' | 'searching';
  text: string;
  href: string;
  minutes: number;
}

export interface LiveOps {
  at: string;
  counts: {
    driversOnline: number;
    driversBusy: number;
    driversAvailable: number;
    ridesSearching: number;
    ridesActive: number;
    ordersPending: number;
    ordersActive: number;
    deliveriesUnassigned: number;
    ordersDelayed: number;
    sos: number;
    couriersOnline: number;
    couriersBusy: number;
  };
  drivers: LiveDriver[];
  couriers: LiveCourier[];
  rides: LiveRide[];
  deliveries: LiveDelivery[];
  alerts: LiveAlert[];
}

export interface PersonRef {
  id: string;
  name: string | null;
  phone: string;
}

export interface AdminOrderRow {
  id: string;
  number: string;
  status: OrderStatus;
  fulfillment: FulfillmentType;
  payment: string;
  total: number;
  commission: number;
  business: { id: string; name: string };
  customer: PersonRef;
  courier: string | null;
  createdAt: string;
  /** Minutes since placing. */
  minutes: number;
  delayed: boolean;
}

export interface StaffNote {
  id: string;
  body: string;
  author: { name: string | null; phone: string } | null;
  createdAt: string;
}

export interface AdminOrderDetail extends AdminOrderRow {
  subtotal: number;
  deliveryFee: number;
  discount: number;
  currency: string;
  /** What the merchant keeps once Dari's commission is taken (completed orders). */
  merchantNet: number;
  address: { text?: string; lat?: number; lng?: number } | null;
  notes: string | null;
  items: { name: string; quantity: number; unitPrice: number; total: number; details: string | null }[];
  businessPhone: string | null;
  delivery: {
    id: string;
    status: string;
    fee: number;
    courier: PersonRef | null;
    assignedAt: string | null;
    completedAt: string | null;
  } | null;
  history: { from: OrderStatus | null; to: OrderStatus; by: string | null; reason: string | null; at: string }[];
  money: { at: string; kind: string; memo: string | null; amount: number; account: string }[];
  staffNotes: StaffNote[];
  can: { cancel: boolean; reassign: boolean; compensate: boolean };
}

export interface AdminCustomer {
  id: string;
  name: string | null;
  phone: string;
  role: PlatformRole;
  createdAt: string;
  lastSeenAt: string | null;
  suspendedAt: string | null;
  suspendReason: string | null;
  phoneVerified: boolean;
  hasPassword: boolean;
  walletBalance: number;
  stats: {
    orders: number;
    completedOrders: number;
    cancelledOrders: number;
    spent: number;
    rides: number;
    ridesCompleted: number;
    ridesCancelled: number;
    tickets: number;
  };
  /** Plain-language warnings (many cancellations, a reported account…). */
  flags: string[];
  driver: { status: string; plate: string; vehicleType: string; rating: number | null } | null;
  businesses: { id: string; name: string; role: string }[];
  recentOrders: AdminOrderRow[];
  recentRides: { id: string; status: string; fare: number; pickup: string; dropoff: string; createdAt: string }[];
  tickets: SupportTicketRow[];
  sessions: { id: string; device: string | null; ip: string | null; createdAt: string; lastUsedAt: string; active: boolean }[];
  staffNotes: StaffNote[];
}

export interface SupportTicketRow {
  id: string;
  number: number;
  category: SupportCategory;
  priority: SupportPriority;
  status: SupportStatus;
  subject: string;
  openedBy: PersonRef;
  assignee: { id: string; name: string | null } | null;
  order: { id: string; number: string } | null;
  rideId: string | null;
  dueAt: string;
  overdue: boolean;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  lastMessageAt: string;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  body: string;
  /** Only staff ever see internal notes. */
  internal: boolean;
  author: { name: string | null; staff: boolean };
  createdAt: string;
}

export interface SupportTicket extends SupportTicketRow {
  messages: SupportMessage[];
}

export interface SupportSummary {
  open: number;
  overdue: number;
  unassigned: number;
  mine: number;
  resolved7d: number;
  /** Average hours from opening to resolution over the last 30 days. */
  avgResolutionHours: number | null;
  agents: { id: string; name: string | null }[];
}

export type { AdminOrderFilter };
