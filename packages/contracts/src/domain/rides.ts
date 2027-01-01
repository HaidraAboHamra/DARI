/**
 * Dari GO rides (docs/SUPER_APP.md §2): vehicle types, the ride state machine, admin pricing
 * and the dispatch schedule. Shared by the API, the website and the app so the price a rider
 * sees before requesting is exactly the price charged.
 */

export const VEHICLE_TYPES = ['moto', 'car', 'car_xl', 'truck'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const VEHICLE_LABEL: Record<VehicleType, string> = { moto: 'دراجة نارية', car: 'تكسي', car_xl: 'سيارة عائلية', truck: 'سوزوكي ونقل' };
export const VEHICLE_HINT: Record<VehicleType, string> = {
  moto: 'الأسرع والأرخص لراكب واحد',
  car: 'حتى ٤ ركاب',
  car_xl: 'حتى ٧ ركاب أو أغراض',
  truck: 'نقل أثاث وبضائع',
};

export const DRIVER_STATUSES = ['pending', 'approved', 'suspended', 'rejected'] as const;
export type DriverStatus = (typeof DRIVER_STATUSES)[number];
export const DRIVER_STATUS_LABEL: Record<DriverStatus, string> = { pending: 'قيد المراجعة', approved: 'معتمد', suspended: 'موقوف', rejected: 'مرفوض' };

export const RIDE_STATUSES = ['scheduled', 'searching', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_drivers'] as const;
export type RideStatus = (typeof RIDE_STATUSES)[number];
export const RIDE_STATUS_LABEL: Record<RideStatus, string> = {
  scheduled: 'محجوز لموعد',
  searching: 'نبحث عن سائق',
  accepted: 'السائق في الطريق إليك',
  arrived: 'السائق وصل',
  in_progress: 'في الرحلة',
  completed: 'انتهت الرحلة',
  cancelled: 'أُلغيت',
  no_drivers: 'لا يوجد سائق متاح',
};
/** The steps a rider follows, and where a live ride stands among them. */
export const RIDE_STAGE_LABEL = ['نبحث عن سائق', 'في الطريق إليك', 'وصل إليك', 'في الرحلة'] as const;
export const rideStage = (s: RideStatus): number => ({ scheduled: 0, searching: 0, accepted: 1, arrived: 2, in_progress: 3, completed: 3, cancelled: 0, no_drivers: 0 })[s];
/** The same states as the driver reads them. */
export const RIDE_DRIVER_STATUS_LABEL: Partial<Record<RideStatus, string>> = {
  accepted: 'في الطريق إلى الراكب',
  arrived: 'بانتظار الراكب',
  in_progress: 'في الرحلة إلى الوجهة',
};

/** Booking ahead (taxi, van or truck): how far ahead, and when the search for a driver starts. */
export const RIDE_SCHEDULE = { minMinutesAhead: 30, maxDaysAhead: 7, dispatchLeadMinutes: 10, maxUpcoming: 3 } as const;

/** A rider or driver has at most one ride in these states. */
export const RIDE_ACTIVE_STATUSES = ['searching', 'accepted', 'arrived', 'in_progress'] as const satisfies readonly RideStatus[];
export const RIDE_DRIVER_ACTIVE_STATUSES = ['accepted', 'arrived', 'in_progress'] as const satisfies readonly RideStatus[];
export const isRideActive = (s: RideStatus): boolean => (RIDE_ACTIVE_STATUSES as readonly RideStatus[]).includes(s);

/** The state in the rider's words, for the top of their screen. */
export const RIDE_HEADLINE: Record<RideStatus, string> = {
  scheduled: 'مشوارك محجوز',
  searching: 'نبحث عن أقرب سائق',
  accepted: 'السائق في الطريق إليك',
  arrived: 'السائق وصل وهو بانتظارك',
  in_progress: 'في الطريق إلى وجهتك',
  completed: 'وصلت بالسلامة',
  cancelled: 'أُلغي المشوار',
  no_drivers: 'لم نجد سائقاً متاحاً الآن',
};
/** The same for whoever opens the shared link: family, not the rider. */
export const RIDE_SHARED_HEADLINE: Record<RideStatus, string> = {
  ...RIDE_HEADLINE,
  scheduled: 'المشوار محجوز',
  accepted: 'السائق في الطريق إلى الراكب',
  arrived: 'السائق عند الراكب',
  in_progress: 'في الطريق إلى الوجهة',
  completed: 'انتهت الرحلة بالسلامة',
};
export const RIDE_SHARED_STAGE_LABEL = ['نبحث عن سائق', 'في الطريق', 'عند الراكب', 'في الرحلة'] as const;

/** Trips shorter or longer than this are not taken (road km). */
export const RIDE_TRIP_KM = { min: 0.2, max: 150 } as const;
/** Who to call first in an emergency. */
export const EMERGENCY_NUMBERS = { police: '112', ambulance: '110' } as const;

export const RIDE_CANCEL_REASONS = ['تأخر السائق', 'غيّرت خطتي', 'طلبت بالخطأ', 'وجدت وسيلة أخرى'] as const;
/** One tap instead of typing, for the rider and for a driver at the wheel. */
export const RIDE_QUICK = {
  rider: ['أنا بانتظارك', 'دقيقتان وأنزل', 'أين أنت الآن؟', 'معي أغراض'],
  driver: ['أنا في الطريق', 'وصلت', 'أين تقف بالضبط؟', 'سأتأخر قليلاً بسبب الزحام'],
} as const;

/** «كيا ريو أبيض». */
export const carName = (v: { make: string; model: string; color: string }): string => [v.make, v.model, v.color].filter(Boolean).join(' ');

/** Which ride steps a driver may take next. */
export const RIDE_DRIVER_NEXT: Partial<Record<RideStatus, { status: 'arrived' | 'in_progress' | 'completed'; label: string }>> = {
  accepted: { status: 'arrived', label: 'وصلت لنقطة الانطلاق' },
  arrived: { status: 'in_progress', label: 'ابدأ الرحلة' },
  in_progress: { status: 'completed', label: 'أنهِ الرحلة' },
};

export const RIDE_PAYMENTS = ['cash', 'wallet'] as const;
export type RidePayment = (typeof RIDE_PAYMENTS)[number];
export const RIDE_PAYMENT_LABEL: Record<RidePayment, string> = { cash: 'نقداً للسائق', wallet: 'محفظة داري' };

export const RIDE_CANCELLERS = ['rider', 'driver', 'staff'] as const;
export type RideCanceller = (typeof RIDE_CANCELLERS)[number];

export const DRIVER_PLAN_IDS = ['daily', 'weekly', 'monthly'] as const;
export type DriverPlanId = (typeof DRIVER_PLAN_IDS)[number];

export interface VehiclePricing {
  enabled: boolean;
  /** Opening fare (stored lira units, see domain/lira). */
  base: number;
  perKm: number;
  perMinute: number;
  minFare: number;
  /** Dari's share of the fare, in basis points (1500 = 15%). */
  commissionBps: number;
}

export interface DriverPlan {
  id: DriverPlanId;
  label: string;
  days: number;
  price: number;
  /** Commission while subscribed, in basis points (lower than the vehicle's). */
  commissionBps: number;
}

export interface RideSettings {
  vehicles: Record<VehicleType, VehiclePricing>;
  /** Fares are rounded up to this (stored lira units). */
  roundTo: number;
  /** Straight line × this ≈ the road distance. */
  roadFactor: number;
  /** Average city speed for the time estimate. */
  speedKmh: number;
  /** Dispatch: search radius (km) growing every `stepSeconds`, then `no_drivers` after `timeoutSeconds`. */
  radiiKm: number[];
  stepSeconds: number;
  timeoutSeconds: number;
  /** Subscribed drivers see a new ride this many seconds before others. */
  subscriberHeadStartSeconds: number;
  /** How far below zero a new driver's wallet may go to hold cash-ride commissions. */
  driverCreditLimit: number;
  plans: DriverPlan[];
}

export const DEFAULT_RIDE_SETTINGS: RideSettings = {
  vehicles: {
    moto: { enabled: true, base: 3000, perKm: 1500, perMinute: 150, minFare: 5000, commissionBps: 1000 },
    car: { enabled: true, base: 5000, perKm: 2500, perMinute: 250, minFare: 8000, commissionBps: 1500 },
    car_xl: { enabled: true, base: 7000, perKm: 3500, perMinute: 300, minFare: 12000, commissionBps: 1500 },
    truck: { enabled: true, base: 15000, perKm: 5000, perMinute: 400, minFare: 25000, commissionBps: 1200 },
  },
  roundTo: 500,
  roadFactor: 1.3,
  speedKmh: 25,
  radiiKm: [2, 4, 8],
  stepSeconds: 15,
  timeoutSeconds: 120,
  subscriberHeadStartSeconds: 5,
  driverCreditLimit: 50000,
  plans: [
    { id: 'daily', label: 'يومي', days: 1, price: 5000, commissionBps: 500 },
    { id: 'weekly', label: 'أسبوعي', days: 7, price: 30000, commissionBps: 500 },
    { id: 'monthly', label: 'شهري', days: 30, price: 100000, commissionBps: 300 },
  ],
};

interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Road distance (km, one decimal) and minutes for a trip. */
export function estimateTrip(pickup: LatLng, dropoff: LatLng, s: Pick<RideSettings, 'roadFactor' | 'speedKmh'> = DEFAULT_RIDE_SETTINGS): { distanceKm: number; minutes: number } {
  const distanceKm = Math.round(haversineKm(pickup, dropoff) * s.roadFactor * 10) / 10;
  return { distanceKm, minutes: Math.max(1, Math.round((distanceKm / s.speedKmh) * 60)) };
}

/** The fixed fare for a trip: base + distance + time, at least the minimum, rounded up. */
export function rideFare(p: VehiclePricing, trip: { distanceKm: number; minutes: number }, roundTo: number): number {
  const raw = Math.max(p.minFare, p.base + p.perKm * trip.distanceKm + p.perMinute * trip.minutes);
  const step = Math.max(1, roundTo);
  return Math.ceil(raw / step) * step;
}

export const commissionOf = (fare: number, bps: number): number => Math.round((fare * bps) / 10000);

/** Search radius for a ride of this age, or null once it has timed out. */
export function dispatchRadiusKm(ageSeconds: number, s: Pick<RideSettings, 'radiiKm' | 'stepSeconds' | 'timeoutSeconds'>): number | null {
  if (ageSeconds >= s.timeoutSeconds) return null;
  const step = Math.min(s.radiiKm.length - 1, Math.floor(Math.max(0, ageSeconds) / s.stepSeconds));
  return s.radiiKm[step] ?? null;
}

/**
 * Whether a search of this age has reached a driver: the nearest one first (`rank` 0), then one
 * more every `stepSeconds`, inside a radius that grows with the same steps.
 */
export function rideReaches(s: Pick<RideSettings, 'radiiKm' | 'stepSeconds' | 'timeoutSeconds'>, driver: { ageSeconds: number; km: number; rank: number }): boolean {
  const radius = driver.ageSeconds < 0 ? null : dispatchRadiusKm(driver.ageSeconds, s);
  return radius !== null && driver.km <= radius && driver.rank <= Math.floor(driver.ageSeconds / s.stepSeconds);
}

