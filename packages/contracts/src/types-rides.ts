import type { DriverPlanId, DriverStatus, RideCanceller, RidePayment, RideStatus, VehicleType } from './domain/rides';
import type { GeoPoint } from './schemas/common';

export interface RidePlaceView {
  text: string;
  location: GeoPoint;
}

export interface RideQuoteOption {
  vehicleType: VehicleType;
  fare: number;
  /** Online drivers of this type within the widest search radius. */
  nearby: number;
  /** Minutes for the nearest one to arrive, when there is one. */
  etaMinutes: number | null;
  /** Where the nearest of them are, to within a street. */
  cars: GeoPoint[];
}

export interface RideQuote {
  distanceKm: number;
  minutes: number;
  options: RideQuoteOption[];
  walletBalance: number;
}

export interface RideVehicle {
  type: VehicleType;
  make: string;
  model: string;
  color: string;
  plate: string;
}

export interface Ride {
  id: string;
  status: RideStatus;
  vehicleType: VehicleType;
  pickup: RidePlaceView;
  dropoff: RidePlaceView;
  distanceKm: number;
  minutes: number;
  fare: number;
  payment: RidePayment;
  note: string | null;
  createdAt: string;
  /** Booked-ahead time (null = right away). */
  scheduledAt: string | null;
  acceptedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: RideCanceller | null;
  cancelReason: string | null;
  /** Rider's view: the four digits to tell the driver, and the link to share the trip. */
  pin?: string;
  shareToken?: string;
  driver: {
    name: string;
    /** Empty a day after the trip (until then it finds what was left in the car). */
    phone: string;
    photoUrl: string | null;
    rating: number | null;
    trips: number;
    vehicle: RideVehicle;
    location: GeoPoint | null;
  } | null;
  /** Until the driver reaches the rider, then until they arrive. */
  etaMinutes: number | null;
  /** Driver's view. */
  rider?: { name: string; phone: string; rating: number | null };
  /** Driver's view: Dari's share and what the driver keeps. */
  commission?: number;
  /** Change the driver put in the rider's wallet (cash rides). */
  change: number;
  myRating: number | null;
  /** Seconds left before the search gives up (searching only). */
  searchEndsIn?: number;
  sos: boolean;
}

/** What a driver sees before accepting. */
export interface RideOffer {
  id: string;
  vehicleType: VehicleType;
  pickup: RidePlaceView;
  dropoff: RidePlaceView;
  distanceKm: number;
  minutes: number;
  fare: number;
  commission: number;
  payment: RidePayment;
  /** From the driver to the pickup. */
  pickupKm: number;
  riderRating: number | null;
  note: string | null;
}

export interface DriverProfile {
  status: DriverStatus;
  note: string | null;
  vehicle: RideVehicle;
  photoUrl: string | null;
  licenseUrl: string | null;
  online: boolean;
  rating: number | null;
  trips: number;
  plan: DriverPlanId | null;
  planExpiresAt: string | null;
  balance: number;
  creditLimit: number;
  today: { trips: number; fares: number; commission: number };
  activeRide: Ride | null;
}

/** «داري GO» driver screen in one call. */
export interface DriverHome {
  driver: DriverProfile | null;
  offers: RideOffer[];
  plans: { id: DriverPlanId; label: string; days: number; price: number; commissionBps: number }[];
}

/** Public trip-share page (no phone numbers). */
export interface RideShare {
  status: RideStatus;
  vehicleType: VehicleType;
  pickup: RidePlaceView;
  dropoff: RidePlaceView;
  driver: { name: string; vehicle: RideVehicle; location: GeoPoint | null } | null;
  etaMinutes: number | null;
  riderName: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface AdminDriver {
  userId: string;
  name: string | null;
  phone: string;
  status: DriverStatus;
  note: string | null;
  vehicle: RideVehicle;
  photoUrl: string | null;
  licenseUrl: string | null;
  online: boolean;
  lastSeenAt: string | null;
  rating: number | null;
  trips: number;
  plan: DriverPlanId | null;
  planExpiresAt: string | null;
  balance: number;
  createdAt: string;
}

export interface AdminRide extends Omit<Ride, 'pin' | 'shareToken' | 'rider' | 'myRating'> {
  rider: { name: string | null; phone: string };
  commission: number;
  riderRating: number | null;
  driverRating: number | null;
}

export interface AdminRidesSummary {
  today: { requested: number; completed: number; cancelled: number; noDrivers: number; fares: number; commission: number };
  drivers: { approved: number; pending: number; online: number; subscribed: number };
  active: number;
  sos: number;
}
