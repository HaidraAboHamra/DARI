import { z } from 'zod';
import { DRIVER_PLAN_IDS, RIDE_PAYMENTS, RIDE_STATUSES, VEHICLE_TYPES } from '../domain/rides';
import { geoPointSchema, urlSchema } from './common';

const text = (max: number) => z.string().trim().min(1).max(max);

/** «انضم كسائق»: the vehicle and its papers; staff approve it. */
export const driverApplySchema = z.object({
  vehicleType: z.enum(VEHICLE_TYPES),
  make: text(40),
  model: text(40),
  color: text(30),
  plate: z.string().trim().min(3, 'أدخل رقم اللوحة').max(20),
  photoUrl: urlSchema.optional(),
  licenseUrl: urlSchema.optional(),
});
export type DriverApplyInput = z.infer<typeof driverApplySchema>;

/** The driver app's heartbeat: where the driver is, and whether they take rides. */
export const driverPingSchema = z.object({ lat: geoPointSchema.shape.lat, lng: geoPointSchema.shape.lng, online: z.boolean().optional() });
export type DriverPingInput = z.infer<typeof driverPingSchema>;

export const rideQuoteSchema = z.object({ pickup: geoPointSchema, dropoff: geoPointSchema });
export type RideQuoteInput = z.infer<typeof rideQuoteSchema>;

const ridePlace = z.object({ text: z.string().trim().min(2).max(200), location: geoPointSchema });
export type RidePlace = z.infer<typeof ridePlace>;

export const rideRequestSchema = z.object({
  city: z.string().trim().min(2).max(60),
  pickup: ridePlace,
  dropoff: ridePlace,
  vehicleType: z.enum(VEHICLE_TYPES),
  payment: z.enum(RIDE_PAYMENTS).default('cash'),
  note: z.string().trim().max(200).optional(),
  /** Book for later (see RIDE_SCHEDULE); omitted = now. */
  scheduledAt: z.coerce.date().optional(),
  /** Client-made id of this request: a retry never books two cars. */
  key: z.uuid(),
});
export type RideRequestInput = z.infer<typeof rideRequestSchema>;

export const rideCancelSchema = z.object({ reason: z.string().trim().min(2, 'اختر سبب الإلغاء').max(200) });
export type RideCancelInput = z.infer<typeof rideCancelSchema>;

export const rideAdvanceSchema = z.object({
  status: z.enum(['arrived', 'in_progress', 'completed']),
  /** Required to start: the rider's four digits. */
  pin: z.string().regex(/^\d{4}$/).optional(),
  /** Cash rides: change the driver puts in the rider's wallet instead of coins. */
  change: z.coerce.number().int().min(0).max(100_000).optional(),
});
export type RideAdvanceInput = z.infer<typeof rideAdvanceSchema>;

export const rideRateSchema = z.object({ stars: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(300).optional() });
export type RideRateInput = z.infer<typeof rideRateSchema>;

export const driverSubscribeSchema = z.object({ plan: z.enum(DRIVER_PLAN_IDS), key: z.uuid() });
export type DriverSubscribeInput = z.infer<typeof driverSubscribeSchema>;

export const driverReviewSchema = z.object({
  status: z.enum(['approved', 'rejected', 'suspended']),
  note: z.string().trim().max(200).optional(),
});
export type DriverReviewInput = z.infer<typeof driverReviewSchema>;

export const driversQuerySchema = z.object({ status: z.enum(['pending', 'approved', 'suspended', 'rejected']).optional() });
export const ridesQuerySchema = z.object({ status: z.enum(RIDE_STATUSES).optional() });

const money = z.coerce.number().int().min(0).max(10_000_000);
const bps = z.coerce.number().int().min(0).max(5000);
const vehiclePricing = z.object({ enabled: z.boolean(), base: money, perKm: money, perMinute: money, minFare: money, commissionBps: bps });
const plan = z.object({
  id: z.enum(DRIVER_PLAN_IDS),
  label: text(30),
  days: z.coerce.number().int().min(1).max(365),
  price: money,
  commissionBps: bps,
});
export const rideSettingsSchema = z.object({
  vehicles: z.object({ moto: vehiclePricing, car: vehiclePricing, car_xl: vehiclePricing, truck: vehiclePricing }),
  roundTo: z.coerce.number().int().min(1).max(10_000),
  roadFactor: z.coerce.number().min(1).max(2),
  speedKmh: z.coerce.number().min(5).max(120),
  radiiKm: z.array(z.coerce.number().min(0.5).max(50)).min(1).max(6),
  stepSeconds: z.coerce.number().int().min(5).max(120),
  timeoutSeconds: z.coerce.number().int().min(30).max(900),
  subscriberHeadStartSeconds: z.coerce.number().int().min(0).max(60),
  driverCreditLimit: money,
  plans: z.array(plan).max(3),
});
