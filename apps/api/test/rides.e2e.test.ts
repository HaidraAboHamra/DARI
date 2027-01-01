import type { AdminDriver, AdminRidesSummary, ChatMessage, DriverHome, Ride, RideQuote, RideShare, WalletOverview } from '@dari/contracts';
import { DEFAULT_RIDE_SETTINGS, dispatchRadiusKm, estimateTrip, rideFare } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RidesService } from '../src/modules/rides/rides.service';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';

const CENTRE = { lat: 35.0113, lng: 37.0532 };
const EAST = { lat: 35.0135, lng: 37.0745 };
const DRIVER_NEAR = { lat: 35.0121, lng: 37.0551 };
const DRIVER_NEXT = { lat: 35.0163, lng: 37.0551 };
const FAR = { lat: 35.12, lng: 37.0532 };

/** Dari GO (docs/SUPER_APP.md §2): drivers, fixed fares, dispatch, the trip and its money. */
describe('rides (e2e)', () => {
  let h: Harness;
  let admin: string;
  let rider: string;
  let driver: string;
  let driver2: string;
  let driverId: string;
  let driver2Id: string;
  const call = (token: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const wallet = async (token: string) => (await call(token, 'GET', '/wallet')).json<WalletOverview>();
  const request = (payment: 'cash' | 'wallet' = 'cash', vehicleType = 'car', more: object = {}) =>
    call(rider, 'POST', '/rides', {
      city: 'salamiyah',
      pickup: { text: 'دوار المدينة', location: CENTRE },
      dropoff: { text: 'الحي الشرقي', location: EAST },
      vehicleType,
      payment,
      key: uuid(),
      ...more,
    });
  const ago = (rideId: string, seconds: number) =>
    h.db.execute(sql`update rides set search_started_at = now() - make_interval(secs => ${seconds}) where id = ${rideId}`);

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
    rider = await loginAs(h.app, 'citizen');
    driver = await loginAs(h.app, 'courier');
    driver2 = await loginAs(h.app, 'editor');
  });
  afterAll(() => h.close());

  it('prices the same way the app shows it, before any driver is online', async () => {
    const q = (await call(rider, 'POST', '/rides/quote', { pickup: CENTRE, dropoff: EAST })).json<RideQuote>();
    const trip = estimateTrip(CENTRE, EAST);
    expect(q.distanceKm).toBe(trip.distanceKm);
    expect(q.options.map((o) => o.vehicleType)).toEqual(['moto', 'car', 'car_xl', 'truck']);
    expect(q.options.find((o) => o.vehicleType === 'car')!.fare).toBe(rideFare(DEFAULT_RIDE_SETTINGS.vehicles.car, trip, 500));
    expect(q.options.every((o) => o.nearby === 0 && o.etaMinutes === null)).toBe(true);
    expect(dispatchRadiusKm(0, DEFAULT_RIDE_SETTINGS)).toBe(2);
    expect(dispatchRadiusKm(20, DEFAULT_RIDE_SETTINGS)).toBe(4);
    expect(dispatchRadiusKm(119, DEFAULT_RIDE_SETTINGS)).toBe(8);
    expect(dispatchRadiusKm(120, DEFAULT_RIDE_SETTINGS)).toBeNull();
  });

  it('signs drivers up, and only approved ones go online', async () => {
    const vehicle = { vehicleType: 'car', make: 'كيا', model: 'ريو', color: 'أبيض', plate: 'حماة 123456' };
    const applied = (await call(driver, 'POST', '/driver/apply', vehicle)).json<DriverHome>();
    expect(applied.driver?.status).toBe('pending');
    expect((await call(driver2, 'POST', '/driver/apply', { ...vehicle, plate: 'حماة 123456' })).json<{ error: { code: string } }>().error.code).toBe('PLATE_TAKEN');
    expect((await call(driver2, 'POST', '/driver/apply', { ...vehicle, plate: 'حماة 654321' })).statusCode).toBe(200);
    expect((await call(driver, 'POST', '/driver/ping', { ...DRIVER_NEAR, online: true })).statusCode).toBe(403);

    expect((await call(rider, 'GET', '/admin/rides/drivers')).statusCode).toBe(403);
    const pending = (await call(admin, 'GET', '/admin/rides/drivers?status=pending')).json<AdminDriver[]>();
    expect(pending).toHaveLength(2);
    driverId = pending.find((d) => d.vehicle.plate === 'حماة 123456')!.userId;
    driver2Id = pending.find((d) => d.vehicle.plate === 'حماة 654321')!.userId;
    for (const id of [driverId, driver2Id]) {
      expect((await call(admin, 'POST', `/admin/rides/drivers/${id}/review`, { status: 'approved' })).json<AdminDriver>().status).toBe('approved');
    }
    // Approval: credit for cash-ride commissions, and a cash-in point for riders.
    const w = await wallet(driver);
    expect(w.creditLimit).toBe(DEFAULT_RIDE_SETTINGS.driverCreditLimit);
    expect(w.cashIn?.kind).toBe('driver');

    expect((await call(driver, 'POST', '/driver/ping', { ...DRIVER_NEAR, online: true })).json<{ online: boolean }>().online).toBe(true);
    const q = (await call(rider, 'POST', '/rides/quote', { pickup: CENTRE, dropoff: EAST })).json<RideQuote>();
    const car = q.options.find((o) => o.vehicleType === 'car')!;
    expect(car.nearby).toBe(1);
    // The map shows that a car is around, not the door it stands at.
    expect(car.cars).toEqual([{ lat: 35.012, lng: 37.055 }]);
    expect(car.etaMinutes).toBeGreaterThanOrEqual(1);
  });

  it('runs a cash ride end to end: dispatch, PIN, commission, change, ratings', async () => {
    const res = await request('cash');
    expect(res.statusCode).toBe(201);
    const ride = res.json<Ride>();
    expect(ride.status).toBe('searching');
    expect(ride.pin).toMatch(/^\d{4}$/);
    expect((await request('cash')).json<{ error: { code: string } }>().error.code).toBe('RIDE_ACTIVE');

    // Subscribers see a new ride a few seconds first; this driver is not subscribed.
    expect((await call(driver, 'GET', '/driver')).json<DriverHome>().offers).toHaveLength(0);
    await ago(ride.id, 6);
    // Driver 2 is far: outside every radius. Driver 1 is 200 m away.
    await call(driver2, 'POST', '/driver/ping', { ...FAR, online: true });
    expect((await call(driver2, 'GET', '/driver')).json<DriverHome>().offers).toHaveLength(0);
    const home = (await call(driver, 'GET', '/driver')).json<DriverHome>();
    expect(home.offers.map((o) => o.id)).toEqual([ride.id]);
    const offer = home.offers[0]!;
    expect(offer.commission).toBe(Math.round((ride.fare * DEFAULT_RIDE_SETTINGS.vehicles.car.commissionBps) / 10000));

    const accepted = (await call(driver, 'POST', `/driver/rides/${ride.id}/accept`)).json<Ride>();
    expect(accepted.status).toBe('accepted');
    expect(accepted.rider?.phone).toBe('+963900000005');
    expect(accepted).not.toHaveProperty('pin');
    expect((await call(driver2, 'POST', `/driver/rides/${ride.id}/accept`)).json<{ error: { code: string } }>().error.code).toBe('RIDE_TAKEN');
    expect((await wallet(driver)).balance).toBe(-offer.commission);

    const seen = (await call(rider, 'GET', `/rides/${ride.id}`)).json<Ride>();
    expect(seen.driver?.vehicle.plate).toBe('حماة 123456');
    expect(seen.driver?.location).toEqual(DRIVER_NEAR);
    const share = await h.app.inject({ method: 'GET', url: `/api/v1/rides/share/${ride.shareToken}` });
    expect(share.json<RideShare>().driver?.vehicle.plate).toBe('حماة 123456');
    expect(JSON.stringify(share.json())).not.toContain('+963');

    expect((await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'in_progress', pin: ride.pin })).statusCode).toBe(409);
    expect((await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'arrived' })).json<Ride>().status).toBe('arrived');
    const wrong = ride.pin === '0000' ? '1111' : '0000';
    expect((await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'in_progress', pin: wrong })).statusCode).toBe(400);
    expect((await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'in_progress', pin: ride.pin })).json<Ride>().status).toBe('in_progress');
    expect((await call(rider, 'POST', `/rides/${ride.id}/cancel`, { reason: 'تأخير' })).statusCode).toBe(409);

    const done = (await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'completed', change: 2000 })).json<Ride>();
    expect(done.status).toBe('completed');
    expect(done.change).toBe(2000);
    expect((await wallet(rider)).balance).toBe(2000);
    expect((await wallet(driver)).balance).toBe(-offer.commission - 2000);

    expect((await call(rider, 'GET', '/rides/current')).json<{ ride: Ride | null }>().ride?.id).toBe(ride.id);
    expect((await call(rider, 'POST', `/rides/${ride.id}/rate`, { stars: 5 })).json<Ride>().myRating).toBe(5);
    expect((await call(rider, 'POST', `/rides/${ride.id}/rate`, { stars: 1 })).statusCode).toBe(409);
    expect((await call(driver, 'POST', `/rides/${ride.id}/rate`, { stars: 4 })).statusCode).toBe(200);
    expect((await call(rider, 'GET', '/rides/current')).json<{ ride: Ride | null }>().ride).toBeNull();

    const me = (await call(driver, 'GET', '/driver')).json<DriverHome>().driver!;
    expect(me.rating).toBe(5);
    expect(me.trips).toBe(1);
    expect(me.today).toEqual({ trips: 1, fares: ride.fare, commission: offer.commission });
  });

  it('pays from the wallet: rider pays the fare, driver keeps it net of commission', async () => {
    await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000005', amount: 100_000, reason: 'رصيد تجربة' });
    const riderBefore = (await wallet(rider)).balance;
    const driverBefore = (await wallet(driver)).balance;
    const ride = (await request('wallet')).json<Ride>();
    expect(ride.payment).toBe('wallet');
    const accepted = (await call(driver, 'POST', `/driver/rides/${ride.id}/accept`)).json<Ride>();
    await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'arrived' });
    await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'in_progress', pin: ride.pin });
    const done = (await call(driver, 'POST', `/driver/rides/${ride.id}/advance`, { status: 'completed' })).json<Ride>();
    expect(done.payment).toBe('wallet');
    expect((await wallet(rider)).balance).toBe(riderBefore - ride.fare);
    expect((await wallet(driver)).balance).toBe(driverBefore + ride.fare - accepted.commission!);
  });

  it('widens the search with time, and ends with no drivers', async () => {
    const ride = (await request('cash')).json<Ride>();
    // Driver 2 waits ~5.4 km away: outside 2 and 4 km, inside 8 km.
    await call(driver2, 'POST', '/driver/ping', { lat: 35.06, lng: 37.0532, online: true });
    expect((await call(driver2, 'GET', '/driver')).json<DriverHome>().offers).toHaveLength(0);
    await ago(ride.id, 35);
    expect((await call(driver2, 'GET', '/driver')).json<DriverHome>().offers.map((o) => o.id)).toEqual([ride.id]);
    await call(driver2, 'POST', `/driver/rides/${ride.id}/decline`);
    expect((await call(driver2, 'GET', '/driver')).json<DriverHome>().offers).toHaveLength(0);
    await ago(ride.id, 125);
    expect((await call(rider, 'GET', `/rides/${ride.id}`)).json<Ride>().status).toBe('no_drivers');
  });

  it('releases the held commission when a ride is cancelled, and re-dispatches when a driver backs out', async () => {
    const before = (await wallet(driver)).balance;
    const ride = (await request('cash')).json<Ride>();
    expect((await call(driver, 'POST', `/driver/rides/${ride.id}/accept`)).statusCode).toBe(200);
    expect((await wallet(driver)).balance).toBeLessThan(before);

    const dropped = await call(driver, 'POST', `/rides/${ride.id}/cancel`, { reason: 'عطل في السيارة' });
    expect(dropped.statusCode).toBe(200);
    expect((await wallet(driver)).balance).toBe(before);
    const again = (await call(rider, 'GET', `/rides/${ride.id}`)).json<Ride>();
    expect(again.status).toBe('searching');
    expect(again.driver).toBeNull();
    expect((await call(driver, 'GET', '/driver')).json<DriverHome>().offers).toHaveLength(0);

    await call(driver2, 'POST', '/driver/ping', { ...DRIVER_NEAR, online: true });
    await call(driver2, 'POST', `/driver/rides/${ride.id}/accept`);
    const cancelled = (await call(rider, 'POST', `/rides/${ride.id}/cancel`, { reason: 'تغيرت خطتي' })).json<Ride>();
    expect(cancelled.status).toBe('cancelled');
    expect((await wallet(driver2)).balance).toBe(0);
  });

  it('subscriptions lower the commission; SOS alerts staff; admins see the day', async () => {
    await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000004', amount: 50_000, reason: 'رصيد تجربة' });
    const home = (await call(driver2, 'POST', '/driver/subscribe', { plan: 'weekly', key: uuid() })).json<DriverHome>();
    expect(home.driver?.plan).toBe('weekly');
    expect(home.driver?.balance).toBe(20_000);

    await call(driver, 'POST', '/driver/ping', { ...FAR, online: false });
    const ride = (await request('cash')).json<Ride>();
    const offer = (await call(driver2, 'GET', '/driver')).json<DriverHome>().offers[0]!;
    expect(offer.commission).toBe(Math.round((ride.fare * 500) / 10000));
    await call(driver2, 'POST', `/driver/rides/${ride.id}/accept`);

    expect((await call(rider, 'POST', `/rides/${ride.id}/sos`)).json<{ police: string }>().police).toBe('112');
    const summary = (await call(admin, 'GET', '/admin/rides/summary')).json<AdminRidesSummary>();
    expect(summary.sos).toBe(1);
    expect(summary.active).toBe(1);
    expect(summary.today.completed).toBe(2);
    expect(summary.drivers).toMatchObject({ approved: 2, subscribed: 1 });
    const staffCancel = await call(admin, 'POST', `/admin/rides/${ride.id}/cancel`, { reason: 'بلاغ طوارئ' });
    expect(staffCancel.json<Ride>().status).toBe('cancelled');
    expect((await wallet(driver2)).balance).toBe(20_000);
  });

  it('asks the nearest driver first, then one more every few seconds', async () => {
    const tick = () => h.app.get(RidesService).tick();
    const offered = async (token: string) => (await call(token, 'GET', '/driver')).json<DriverHome>().offers.map((o) => o.id);
    const rung = async (id: string) => (await h.db.execute<{ ids: string[] }>(sql`select notified_ids as ids from rides where id = ${id}`)).rows[0]!.ids;
    await call(driver, 'POST', '/driver/ping', { ...DRIVER_NEAR, online: true });
    await call(driver2, 'POST', '/driver/ping', { ...DRIVER_NEXT, online: true });
    const ride = (await request()).json<Ride>();
    // The second is a subscriber: a head start, not somebody else's turn.
    expect(await offered(driver2)).toEqual([]);
    expect(await rung(ride.id)).toEqual([]);
    await ago(ride.id, 6);
    await tick();
    expect(await offered(driver)).toEqual([ride.id]);
    expect(await offered(driver2)).toEqual([]);
    expect(await rung(ride.id)).toEqual([driverId]);
    await ago(ride.id, 16);
    await tick();
    expect(await offered(driver2)).toEqual([ride.id]);
    expect(await rung(ride.id)).toEqual([driverId, driver2Id]);

    // He passes: the next one moves up at once.
    await ago(ride.id, 6);
    await call(driver, 'POST', `/driver/rides/${ride.id}/decline`);
    expect(await offered(driver)).toEqual([]);
    expect(await offered(driver2)).toEqual([ride.id]);
    await call(driver2, 'POST', `/driver/rides/${ride.id}/accept`);
    expect((await call(rider, 'GET', `/rides/${ride.id}`)).json<Ride>().etaMinutes).toBe(estimateTrip(DRIVER_NEXT, CENTRE).minutes);

    // They talk until the ride ends, and nobody else listens.
    const body = 'أنا أمام الصيدلية';
    expect((await call(rider, 'POST', `/rides/${ride.id}/messages`, { body })).json<ChatMessage[]>()).toMatchObject([{ mine: true, body }]);
    expect((await call(driver2, 'GET', `/rides/${ride.id}/messages`)).json<ChatMessage[]>()).toMatchObject([{ mine: false, body }]);
    expect((await call(driver, 'GET', `/rides/${ride.id}/messages`)).statusCode).toBe(403);
    await call(rider, 'POST', `/rides/${ride.id}/cancel`, { reason: 'تغيرت خطتي' });
    expect((await call(rider, 'POST', `/rides/${ride.id}/messages`, { body })).statusCode).toBe(409);
  });

  it('starts a booked ride on time, without anybody opening the app', async () => {
    const booked = (await request('cash', 'car', { scheduledAt: new Date(Date.now() + 3 * 3_600_000).toISOString() })).json<Ride>();
    expect(booked.status).toBe('scheduled');
    await ago(booked.id, 0);
    await h.app.get(RidesService).tick();
    const inbox = (await call(rider, 'GET', '/me/notifications')).json<{ items: { type: string; data: { href: string } }[] }>();
    expect(inbox.items[0]).toMatchObject({ type: 'ride.scheduled', data: { href: `/rides/${booked.id}` } });
    expect((await call(rider, 'GET', '/rides/current')).json<{ ride: Ride }>().ride.id).toBe(booked.id);
    await call(rider, 'POST', `/rides/${booked.id}/cancel`, { reason: 'تغيرت خطتي' });
  });

  it('lets a driver stop work without a position', async () => {
    expect((await call(driver, 'POST', '/driver/offline')).json<DriverHome>().driver?.online).toBe(false);
  });
});
