import type { OrderItemOption } from '../types';
import { isTable, type SeatingLayout } from './seating';

/**
 * Dine-in (docs/RESTAURANT.md): a table's open check ("tab"), its dishes in courses,
 * the kitchen display per station, and the QR code on each table.
 *
 * Item life cycle:  held → fired → ready → served   (void at any point, with a reason once fired)
 *  - held:   added for a later course; waits until the waiter fires that course.
 *  - fired:  on the kitchen screen of its station.
 *  - ready:  the station bumped it; the waiter picks it up.
 *  - served: on the table.
 */
export const DINING_ITEM_STATUSES = ['held', 'fired', 'ready', 'served', 'void'] as const;
export type DiningItemStatus = (typeof DINING_ITEM_STATUSES)[number];
export const DINING_ITEM_STATUS_LABEL: Readonly<Record<DiningItemStatus, string>> = {
  held: 'بانتظار دوره',
  fired: 'في المطبخ',
  ready: 'جاهز للتقديم',
  served: 'قُدِّم',
  void: 'ملغى',
};

export const DINING_TAB_STATUSES = ['open', 'closed', 'cancelled'] as const;
export type DiningTabStatus = (typeof DINING_TAB_STATUSES)[number];

/** Who put the dish on the check. */
export const DINING_SOURCES = ['staff', 'guest'] as const;
export type DiningSource = (typeof DINING_SOURCES)[number];

/** What a guest asked for from the table's QR page. */
export const DINING_REQUESTS = ['waiter', 'bill'] as const;
export type DiningRequest = (typeof DINING_REQUESTS)[number];
export const DINING_REQUEST_LABEL: Readonly<Record<DiningRequest, string>> = { waiter: 'تطلب النادل', bill: 'تطلب الحساب' };

/** Courses fire in order: the first goes to the kitchen at once, later ones when the waiter says so. */
export const DINING_COURSES = [1, 2, 3] as const;
export type DiningCourse = (typeof DINING_COURSES)[number];
export const DINING_COURSE_LABEL: Readonly<Record<DiningCourse, string>> = { 1: 'أولاً (مقبلات ومشروبات)', 2: 'الأطباق الرئيسية', 3: 'الحلويات' };

/** A kitchen station: its own screen, e.g. «المطبخ»، «المشاوي»، «المشروبات». */
export interface DiningStation {
  id: string;
  name: string;
}
export const DEFAULT_STATIONS: readonly DiningStation[] = [
  { id: 'kitchen', name: 'المطبخ' },
  { id: 'bar', name: 'المشروبات' },
];

/** Table states shown on the floor, in the order the waiter should care about them. */
export const TABLE_STATES = ['request', 'ready', 'cooking', 'seated', 'free'] as const;
export type TableState = (typeof TABLE_STATES)[number];
export const TABLE_STATE_LABEL: Readonly<Record<TableState, string>> = {
  request: 'طلب من الطاولة',
  ready: 'طعام جاهز',
  cooking: 'في المطبخ',
  seated: 'مشغولة',
  free: 'فارغة',
};
export const TABLE_STATE_COLOR: Readonly<Record<TableState, string>> = {
  request: '#B0432C',
  ready: '#286C4E',
  cooking: '#C9A24B',
  seated: '#0B1424',
  free: '#9C9A94',
};

/** Ticket age colours on the kitchen screen: on time, getting late, late. */
export const KDS_WARN_MINUTES = 10;
export const KDS_LATE_MINUTES = 20;
export function ticketAge(firedAt: string, now = Date.now()): { minutes: number; tone: 'ok' | 'warn' | 'late' } {
  const minutes = Math.max(0, Math.floor((now - new Date(firedAt).getTime()) / 60_000));
  return { minutes, tone: minutes >= KDS_LATE_MINUTES ? 'late' : minutes >= KDS_WARN_MINUTES ? 'warn' : 'ok' };
}

/** A table on the floor plan (a table item of the restaurant's layout). */
export interface FloorTable {
  id: string;
  label: string;
  seats: number;
}
export function floorTables(layout: SeatingLayout): FloorTable[] {
  return layout.items.filter((i) => isTable(i.type)).map((i) => ({ id: i.id, label: i.label || i.id, seats: i.seats }));
}

/** Station for a dish: its menu section's route, else the first station. */
export function stationFor(section: string | null, routes: Readonly<Record<string, string>>, stations: readonly DiningStation[]): string {
  const routed = section ? routes[section] : undefined;
  return routed && stations.some((s) => s.id === routed) ? routed : (stations[0]?.id ?? 'kitchen');
}

/** What is billable on a check: everything except voided dishes. */
export function tabTotal(items: readonly Pick<DiningItem, 'status' | 'unitPrice' | 'qty'>[]): number {
  return items.filter((i) => i.status !== 'void').reduce((s, i) => s + i.unitPrice * i.qty, 0);
}

/** The table's state from its open check (or none). */
export function tableState(tab: Pick<DiningTabSummary, 'request' | 'counts'> | null): TableState {
  if (!tab) return 'free';
  if (tab.request) return 'request';
  if (tab.counts.ready > 0) return 'ready';
  if (tab.counts.fired > 0) return 'cooking';
  return 'seated';
}

export interface DiningItem {
  id: string;
  productId: string;
  name: string;
  /** Product price plus chosen options, SYP. */
  unitPrice: number;
  qty: number;
  options: OrderItemOption[];
  note: string | null;
  course: DiningCourse;
  station: string;
  status: DiningItemStatus;
  source: DiningSource;
  addedBy: string | null;
  createdAt: string;
  firedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  voidReason: string | null;
}

export interface DiningTabSummary {
  id: string;
  tableId: string;
  tableLabel: string;
  status: DiningTabStatus;
  guests: number;
  waiterName: string | null;
  openedAt: string;
  /** The course the kitchen is working on; later courses are held. */
  currentCourse: DiningCourse;
  request: DiningRequest | null;
  requestedAt: string | null;
  total: number;
  counts: Record<DiningItemStatus, number>;
}

export interface DiningTab extends DiningTabSummary {
  items: DiningItem[];
  closedAt: string | null;
  /** The POS sale that settled it. */
  saleId: string | null;
  saleNumber: number | null;
}

export interface DiningSettings {
  /** The restaurant floor (a layout of kind `restaurant`). */
  layoutId: string | null;
  stations: DiningStation[];
  /** Menu section → station id. */
  routes: Record<string, string>;
  /** Guests can order from the table's QR page (otherwise the page only shows the menu and calls the waiter). */
  qrOrdering: boolean;
}

export interface FloorTableView extends FloorTable {
  tab: DiningTabSummary | null;
  state: TableState;
  /** Token of the table's QR page (`/t/<code>`). */
  code: string;
}

export interface DiningFloor {
  settings: DiningSettings;
  layout: SeatingLayout | null;
  tables: FloorTableView[];
  /** Menu sections present on the menu, for routing. */
  sections: string[];
}

export interface KdsTicket {
  tabId: string;
  tableLabel: string;
  course: DiningCourse;
  firedAt: string;
  items: DiningItem[];
}

/** The public page behind a table's QR code. */
export interface TableMenu {
  business: { id: string; name: string; slug: string; logoUrl: string | null };
  table: { label: string };
  qrOrdering: boolean;
  /** What this table has ordered so far on the open check (names and status only). */
  ordered: Pick<DiningItem, 'name' | 'qty' | 'status' | 'unitPrice'>[];
  total: number;
  request: DiningRequest | null;
}

/** How a table is named to people: a bare number reads «طاولة ٣», a name («VIP», «تراس ٢») stays as is. */
export function tableTitle(label: string): string {
  return /^\d+$/.test(label.trim()) ? `طاولة ${label.trim()}` : label;
}
