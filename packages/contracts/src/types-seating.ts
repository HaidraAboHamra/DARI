import type { LayoutKind, SeatingLayout } from './domain/seating';

export interface VenueLayout {
  id: string;
  businessId: string;
  name: string;
  kind: LayoutKind;
  layout: SeatingLayout;
  /** Number of seats the plan has. */
  seats: number;
  updatedAt: string;
}

export const SEAT_STATES = ['sold', 'assigned', 'blocked'] as const;
export type SeatState = (typeof SEAT_STATES)[number];
export const SEAT_STATE_LABEL: Readonly<Record<SeatState, string>> = { sold: 'محجوز', assigned: 'لضيف', blocked: 'مغلق' };

/** A taken seat as the public sees it: only that it is taken. */
export interface TakenSeat {
  key: string;
  state: SeatState;
}

/** A taken seat as the organizer sees it. */
export interface SeatHolder extends TakenSeat {
  label: string;
  guestName: string | null;
  guestPhone: string | null;
  note: string | null;
  ticketCode: string | null;
  checkedIn: boolean;
}

export interface EventSeating {
  eventId: string;
  kind: LayoutKind;
  layout: SeatingLayout;
  seatSelection: boolean;
  basePrice: number;
  taken: TakenSeat[];
}

export interface EventSeatingAdmin extends Omit<EventSeating, 'taken'> {
  holders: SeatHolder[];
  /** What the business may do on this event right now (from its services). */
  canSell: boolean;
  canAssignGuests: boolean;
  totals: { seats: number; sold: number; assigned: number; blocked: number; free: number };
}

/** Map colours for held seats on the organizer's map. */
export const SEAT_STATE_COLOR: Readonly<Record<SeatState, string>> = { sold: '#0B1424', assigned: '#286C4E', blocked: '#9C9A94' };
