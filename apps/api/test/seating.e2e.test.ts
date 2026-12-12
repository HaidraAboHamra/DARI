import type { BusinessBilling, CityEvent, EventSeating, EventSeatingAdmin, Ticket, VenueLayout } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';
import { businessByName, grantService } from './helpers/lookup';

/** Venue plans: drawn halls and buses, seat picking at purchase, guest seating, and Dari's on/off switch. */
describe('venue plans and seats (e2e)', () => {
  let h: Harness;
  let admin: string;
  let merchant: string;
  let citizen: string;
  let shopId: string;
  let hall: VenueLayout;
  let event: CityEvent;

  const req = (method: 'GET' | 'POST' | 'PUT', url: string, token: string, payload?: object) => h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const switchService = (service: string, enabled: boolean | null) => req('PUT', `/admin/businesses/${shopId}/services/${service}`, admin, { enabled });
  const buy = (token: string, seats: string[]) => req('POST', `/events/${event.id}/tickets`, token, { seats });

  beforeAll(async () => {
    h = await createHarness();
    [admin, merchant, citizen] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'merchant'), loginAs(h.app, 'citizen')]);
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
    await grantService(h.app, admin, shopId, 'ticketing');
  });
  afterAll(() => h.close());

  it('lets Dari switch a service on and off for one business, whatever its plan', async () => {
    const refused = await req('POST', `/merchant/businesses/${shopId}/layouts/from-template`, merchant, { template: 'wedding' });
    expect(refused.json().error.code).toBe('PLAN_FEATURE');

    expect((await req('PUT', `/admin/businesses/${shopId}/services/seating`, merchant, { enabled: true })).statusCode).toBe(403);
    const on = await switchService('seating', true);
    expect(on.json()).toMatchObject({ service: 'seating', source: 'admin', adminSwitch: true });
    const billing = (await req('GET', `/admin/businesses/${shopId}/billing`, admin)).json<BusinessBilling>();
    expect(billing.services.find((s) => s.service === 'seating')).toMatchObject({ source: 'admin' });

    hall = (await req('POST', `/merchant/businesses/${shopId}/layouts/from-template`, merchant, { template: 'wedding', name: 'صالة الشام' })).json<VenueLayout>();
    expect(hall).toMatchObject({ name: 'صالة الشام', kind: 'hall', seats: 96 });
    const bus = (await req('POST', `/merchant/businesses/${shopId}/layouts/from-template`, merchant, { template: 'bus45' })).json<VenueLayout>();
    expect(bus).toMatchObject({ kind: 'bus', seats: 45 });
  });

  it('rejects a broken drawing', async () => {
    const broken = { ...hall.layout, items: [...hall.layout.items, { ...hall.layout.items[3]!, zoneId: 'ghost' }] };
    const res = await req('PUT', `/merchant/businesses/${shopId}/layouts/${hall.id}`, merchant, { name: 'x1', kind: 'hall', layout: broken });
    expect(res.statusCode).toBe(400);
  });

  it('puts the plan on an event: capacity follows the seats, buyers must pick seats', async () => {
    const created = await req('POST', '/events', merchant, {
      citySlug: 'salamiyah',
      businessId: shopId,
      kind: 'event',
      title: 'حفل زفاف خيري',
      description: 'سهرة موسيقية مع عشاء في صالة الشام.',
      venue: 'صالة الشام',
      startsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      capacity: 10,
      price: 25_000,
    });
    event = created.json<CityEvent>();
    const set = await req('PUT', `/events/${event.id}/seating`, merchant, { layoutId: hall.id, seatSelection: true });
    expect(set.statusCode).toBe(200);
    expect(set.json<EventSeatingAdmin>().totals).toMatchObject({ seats: 96, free: 96 });
    const fresh = (await req('GET', `/events/${event.id}`, citizen)).json<CityEvent>();
    expect(fresh).toMatchObject({ capacity: 96, seatsLeft: 96, hasPlan: true, seatSelection: true });

    const noSeats = await req('POST', `/events/${event.id}/tickets`, citizen, { quantity: 2 });
    expect(noSeats.statusCode).toBe(400);
  });

  it('sells picked seats, whole VIP tables together, and never the same chair twice', async () => {
    const two = await buy(citizen, ['t5-1', 't5-2']);
    expect(two.statusCode).toBe(201);
    expect(two.json<Ticket>()).toMatchObject({ quantity: 2, total: 50_000, seats: ['طاولة 5 · 1', 'طاولة 5 · 2'] });

    const vip = (await buy(citizen, ['t1-3'])).json<Ticket>();
    expect(vip.quantity).toBe(8);

    const other = await login(h.app, '0955777111');
    const [a, b] = await Promise.all([buy(citizen, ['t6-1']), buy(other, ['t6-1', 't6-2'])]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    expect([a, b].find((r) => r.statusCode === 409)!.json().error).toMatchObject({ code: 'SEAT_TAKEN', details: { seats: ['t6-1'] } });

    const ghost = await buy(citizen, ['t99-1']);
    expect(ghost.statusCode).toBe(400);

    const publicView = (await h.app.inject({ method: 'GET', url: `/api/v1/events/${event.id}/seats` })).json<EventSeating>();
    expect(publicView.taken).toHaveLength(11);
    expect(JSON.stringify(publicView)).not.toContain('guestName');
    const fresh = (await req('GET', `/events/${event.id}`, citizen)).json<CityEvent>();
    expect(fresh.seatsLeft).toBe(85);
  });

  it('seats named guests and blocks chairs (guest service), and frees them again', async () => {
    const refused = await req('POST', `/events/${event.id}/seats`, merchant, { seats: ['t9-1', 't9-2'], action: 'assign', guestName: 'عائلة الأحمد' });
    expect(refused.json().error.code).toBe('PLAN_FEATURE');
    await switchService('guest_seating', true);

    const assigned = (await req('POST', `/events/${event.id}/seats`, merchant, { seats: ['t9-1', 't9-2'], action: 'assign', guestName: 'عائلة الأحمد' })).json<EventSeatingAdmin>();
    expect(assigned.holders.find((x) => x.key === 't9-1')).toMatchObject({ state: 'assigned', guestName: 'عائلة الأحمد', label: 'طاولة 9 · 1' });
    await req('POST', `/events/${event.id}/seats`, merchant, { seats: ['t10-1'], action: 'block', note: 'للمصوّر' });
    const sold = await req('POST', `/events/${event.id}/seats`, merchant, { seats: ['t5-1'], action: 'free' });
    expect(sold.json().error.code).toBe('SEAT_TAKEN');
    expect((await req('GET', `/events/${event.id}/seating`, citizen)).statusCode).toBe(403);

    const view = (await req('GET', `/events/${event.id}/seating`, merchant)).json<EventSeatingAdmin>();
    expect(view.totals).toEqual({ seats: 96, sold: 11, assigned: 2, blocked: 1, free: 82 });
    expect(view.holders.find((x) => x.key === 't5-1')!.ticketCode).toMatch(/^T-/);

    await req('POST', `/events/${event.id}/seats`, merchant, { seats: ['t9-1', 't9-2', 't10-1'], action: 'free' });
    expect((await req('GET', `/events/${event.id}`, citizen)).json<CityEvent>().seatsLeft).toBe(85);
  });

  it('frees seats on cancel and shows them at the door', async () => {
    const ticket = (await buy(citizen, ['t7-4'])).json<Ticket>();
    const checked = await req('POST', `/events/${event.id}/check-in`, merchant, { code: ticket.code });
    expect(checked.json()).toMatchObject({ seats: ['طاولة 7 · 4'], status: 'checked_in' });

    const mine = (await req('GET', '/me/tickets', citizen)).json<Ticket[]>();
    const first = mine.find((t) => t.seats.includes('طاولة 5 · 1'))!;
    expect((await req('POST', `/me/tickets/${first.id}/cancel`, citizen)).statusCode).toBe(200);
    const again = await buy(citizen, ['t5-1']);
    expect(again.statusCode).toBe(201);
  });

  it('stops seat sales when Dari switches the service off', async () => {
    await switchService('seating', false);
    const res = await buy(citizen, ['t8-1']);
    expect(res.json().error.code).toBe('PLAN_FEATURE');
    await switchService('seating', null);
  });
});
