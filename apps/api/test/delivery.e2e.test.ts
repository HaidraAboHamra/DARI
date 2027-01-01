import { randomUUID } from 'node:crypto';
import {
  type AdminCourier,
  type AdminDelivery,
  type BusinessSummary,
  courierCommission,
  type CourierHome,
  DEFAULT_COMMISSION_SETTINGS,
  DEFAULT_DELIVERY_SETTINGS,
  type DeliveryMessage,
  type DeliveryTask,
  type DeliveryTrack,
  type ErrandQuote,
  type Order,
  type Page,
  type Product,
  type WalletOverview,
} from '@dari/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { businesses, deliveryOffers, deliveryTasks, orders, users, walletAccounts } from '../src/infrastructure/database/schema';
import { DeliveryService } from '../src/modules/delivery/delivery.service';
import { DispatchService } from '../src/modules/delivery/dispatch.service';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';
import { outboxRelay } from './helpers/worker';

interface Rider {
  token: string;
  id: string;
  phone: string;
  at: { lat: number; lng: number };
}

/** Dari's delivery engine (docs/DELIVERY.md): nearest first, cash both ways, errands, and what goes wrong. */
describe('delivery engine (e2e)', () => {
  let h: Harness;
  let admin: string;
  let citizen: string;
  let merchant: string;
  let shop: BusinessSummary & { lat: number; lng: number };
  let dish: Product;
  let near: Rider;
  let far: Rider;
  let door: { lat: number; lng: number };

  const call = (token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const ok = async <T>(token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, status = 200): Promise<T> => {
    const res = await call(token, method, url, payload);
    expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
    return res.body ? res.json<T>() : (undefined as T);
  };
  const refused = async (token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload: object | undefined, status: number, code?: string) => {
    const res = await call(token, method, url, payload);
    expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
    if (code) expect(res.json<{ error: { code: string } }>().error.code).toBe(code);
  };
  const drain = async () => {
    const relay = outboxRelay(h.app);
    while (await relay.drainOnce());
  };
  const tick = () => h.app.get(DispatchService).tick();
  const home = (r: Rider) => ok<CourierHome>(r.token, 'GET', '/courier');
  const online = (r: Rider, on = true) => ok<{ online: boolean }>(r.token, 'POST', '/courier/ping', { ...r.at, online: on });
  const balance = async (token: string) => (await ok<WalletOverview>(token, 'GET', '/wallet')).balance;
  const shopBalance = async () => {
    const [row] = await h.db.select({ b: walletAccounts.balance }).from(walletAccounts).where(and(eq(walletAccounts.ownerType, 'business'), eq(walletAccounts.ownerId, shop.id)));
    return row?.b ?? 0;
  };
  const move = (orderId: string, status: string, token = merchant) => ok<Order>(token, 'PATCH', `/orders/${orderId}/status`, { status });
  const place = (body: object = {}, token = citizen) =>
    ok<Order>(token, 'POST', '/orders', { businessId: shop.id, fulfillment: 'delivery', address: { text: 'الحي الشمالي، بناء 4', location: door }, items: [{ productId: dish.id, quantity: 2 }], ...body }, 201);
  /** Placed, cooked, and waiting at the counter. */
  const ready = async (body: object = {}) => {
    const o = await place(body);
    for (const s of ['accepted', 'preparing', 'ready']) await move(o.id, s);
    await drain();
    return o;
  };
  const step = (r: Rider, taskId: string, body: object) => ok<CourierHome>(r.token, 'POST', `/courier/tasks/${taskId}/step`, body);
  const take = async (r: Rider) => {
    const offer = (await home(r)).offers[0];
    expect(offer, 'an offer is waiting').toBeDefined();
    const after = await ok<CourierHome>(r.token, 'POST', `/courier/offers/${offer!.id}/accept`);
    return after.tasks.at(-1)!;
  };
  const noAnswer = () => h.db.update(deliveryOffers).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(deliveryOffers.status, 'offered'));
  const foodCommission = (goods: number) => Math.round((goods * DEFAULT_COMMISSION_SETTINGS.byVertical.food!) / 10_000);
  const share = (fee: number) => courierCommission(fee, DEFAULT_DELIVERY_SETTINGS.commissionBps);

  /** North of the shop, this far. */
  const spot = (km: number) => ({ lat: shop.lat + km / 111, lng: shop.lng });
  const join = async (phone: string, km: number): Promise<Rider> => {
    const first = await login(h.app, phone);
    const applied = await ok<CourierHome>(first, 'POST', '/courier/apply', { citySlug: 'salamiyah', vehicle: 'moto', plate: '12345' });
    expect(applied.courier).toMatchObject({ status: 'pending', online: false });
    const at = spot(km);
    await refused(first, 'POST', '/courier/ping', { ...at, online: true }, 403);
    const [u] = await h.db.select({ id: users.id, phone: users.phone }).from(users).where(eq(users.phone, `+963${phone.slice(1)}`));
    await ok<AdminCourier>(admin, 'PATCH', `/admin/couriers/${u!.id}`, { status: 'approved' });
    return { token: await login(h.app, phone), id: u!.id, phone: u!.phone, at };
  };

  beforeAll(async () => {
    h = await createHarness();
    [citizen, merchant, admin] = await Promise.all([loginAs(h.app, 'citizen'), loginAs(h.app, 'merchant'), loginAs(h.app, 'admin')]);
    const items = (await h.app.inject({ method: 'GET', url: '/api/v1/businesses?city=salamiyah&vertical=food&limit=50' })).json<Page<BusinessSummary>>().items;
    const sham = items.find((b) => b.name === 'مطعم الشام')!;
    const [pin] = await h.db.select({ lat: businesses.lat, lng: businesses.lng }).from(businesses).where(eq(businesses.id, sham.id));
    shop = { ...sham, lat: pin!.lat!, lng: pin!.lng! };
    door = { lat: shop.lat - 0.004, lng: shop.lng };
    dish = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${shop.id}/products` })).json<Product[]>().find((p) => p.options.every((g) => g.min === 0))!;
    near = await join('0955000111', 0.3);
    far = await join('0955000222', 1.2);
  });
  afterAll(() => h.close());
  // Each story starts with both couriers on duty in the same two places.
  beforeEach(async () => {
    near.at = spot(0.3);
    far.at = spot(1.2);
    await Promise.all([online(near), online(far)]);
  });

  it('asks the nearest courier first, moves on when he declines, and lets the customer follow', async () => {
    const o = await ready();
    const [offer] = (await home(near)).offers;
    expect(offer).toMatchObject({ type: 'merchant_to_citizen', payment: 'cash', collect: o.total, payAtPickup: o.subtotal, earn: o.deliveryFee - share(o.deliveryFee) });
    expect(offer!.secondsLeft).toBeGreaterThan(0);
    expect((await home(far)).offers).toEqual([]);

    expect((await ok<CourierHome>(near.token, 'POST', `/courier/offers/${offer!.id}/decline`)).offers).toEqual([]);
    const next = (await home(far)).offers[0]!;
    await refused(near.token, 'POST', `/courier/offers/${next.id}/accept`, undefined, 404);
    await refused(near.token, 'POST', `/courier/offers/${offer!.id}/accept`, undefined, 409, 'OFFER_ENDED');
    const task = await take(far);
    expect(task).toMatchObject({ number: o.number, status: 'assigned', nextSteps: ['arrived_pickup', 'picked_up'], items: [{ name: dish.name, quantity: 2 }] });
    expect(task.code).toBeUndefined();

    const seen = (await ok<{ delivery: DeliveryTask }>(citizen, 'GET', `/orders/${o.id}/delivery`)).delivery;
    expect(seen.courier).toMatchObject({ phone: far.phone, location: far.at, vehicle: 'moto' });
    // An order's delivery is followed on the order; the list of errands holds errands only.
    expect((await ok<{ items: DeliveryTask[] }>(citizen, 'GET', '/deliveries')).items.map((t) => t.id)).not.toContain(seen.id);
    expect(seen.etaMinutes).toBeGreaterThan(0);
    expect(seen.code).toMatch(/^\d{4}$/);
    far.at = { lat: shop.lat + 0.001, lng: shop.lng };
    await online(far);
    expect((await ok<DeliveryTask>(citizen, 'GET', `/deliveries/${task.id}`)).courier!.location).toEqual(far.at);

    // A conversation between the two of them only.
    await ok<DeliveryMessage[]>(citizen, 'POST', `/deliveries/${task.id}/messages`, { body: 'الطابق الثاني' });
    expect(await ok<DeliveryMessage[]>(far.token, 'GET', `/deliveries/${task.id}/messages`)).toMatchObject([{ body: 'الطابق الثاني', mine: false }]);
    await refused(near.token, 'GET', `/deliveries/${task.id}/messages`, undefined, 403);
    await refused(near.token, 'GET', `/deliveries/${task.id}`, undefined, 403);

    // The shared link shows the way, never a phone number.
    const link = await h.app.inject({ method: 'GET', url: `/api/v1/track/${seen.trackToken}` });
    expect(link.json<DeliveryTrack>()).toMatchObject({ number: o.number, shopName: shop.name, courier: { phone: null, location: far.at } });
    expect(link.body).not.toContain(far.phone);
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/track/no-such-link' })).statusCode).toBe(404);

    await step(far, task.id, { step: 'arrived_pickup' });
    await step(far, task.id, { step: 'picked_up' });
    expect((await ok<Order>(citizen, 'GET', `/orders/${o.id}`)).status).toBe('out_for_delivery');
    await refused(merchant, 'PATCH', `/orders/${o.id}/status`, { status: 'delivered' }, 409, 'COURIER_CONFIRMS');
    await step(far, task.id, { step: 'arrived_dropoff' });
    expect((await ok<DeliveryTask>(citizen, 'GET', `/deliveries/${task.id}`)).etaMinutes).toBe(0);
    await step(far, task.id, { step: 'delivered' });
    expect((await ok<Order>(citizen, 'GET', `/orders/${o.id}`)).status).toBe('delivered');

    // He paid the shop at the counter and kept the delivery: each owes Dari only its share.
    expect(await balance(far.token)).toBe(-share(o.deliveryFee));
    expect(await shopBalance()).toBe(-foodCommission(o.subtotal));
    expect((await home(far)).courier).toMatchObject({ trips: 1, today: { trips: 1, earned: o.deliveryFee - share(o.deliveryFee) } });

    expect(await ok<DeliveryTask>(citizen, 'POST', `/deliveries/${task.id}/rate`, { stars: 4 })).toMatchObject({ rating: 4 });
    await refused(citizen, 'POST', `/deliveries/${task.id}/rate`, { stars: 5 }, 409, 'ALREADY_RATED');
    expect((await home(far)).courier!.rating).toBe(4);
  });

  it('moves on when nobody answers, then opens to everyone and tells the desk', async () => {
    const o = await ready();
    expect((await home(near)).offers).toHaveLength(1);
    await noAnswer();
    await tick();
    expect((await home(near)).offers).toEqual([]);
    expect((await home(far)).offers).toHaveLength(1);
    await noAnswer();
    expect(await tick()).toBe(0);
    await refused(near.token, 'POST', `/deliveries/${randomUUID()}/claim`, undefined, 409, 'TASK_TAKEN');

    await h.db.update(deliveryTasks).set({ dispatchAt: new Date(Date.now() - 10 * 60_000) }).where(eq(deliveryTasks.orderId, o.id));
    await tick();
    const board = await ok<Page<DeliveryTask>>(near.token, 'GET', '/deliveries/board?city=salamiyah');
    expect(board.items.map((t) => t.orderId)).toContain(o.id);
    expect(await home(near)).toMatchObject({ open: 1 });
    const inbox = await ok<{ items: { type: string }[] }>(admin, 'GET', '/me/notifications');
    expect(inbox.items.some((n) => n.type === 'delivery.unassigned')).toBe(true);
    const desk = await ok<Page<AdminDelivery>>(admin, 'GET', '/admin/deliveries?filter=unassigned');
    expect(desk.items.find((d) => d.orderId === o.id)).toMatchObject({ asked: 2, customer: { name: 'أحمد محمد' }, shop: { name: shop.name } });

    const taskId = board.items.find((t) => t.orderId === o.id)!.id;
    await ok<DeliveryTask>(near.token, 'POST', `/deliveries/${taskId}/claim`);
    await step(near, taskId, { step: 'picked_up' });
    await step(near, taskId, { step: 'delivered' });
  });

  it('lets a courier carry Dari’s cash up to his limit, then takes it back at the office', async () => {
    await ok(admin, 'PATCH', `/admin/couriers/${near.id}`, { cashMode: 'carry_cash', cashLimit: 0 });
    await ready();
    expect((await home(near)).offers).toEqual([]); // no room for cash: the next one is asked
    const other = await take(far);
    await step(far, other.id, { step: 'picked_up' });
    await step(far, other.id, { step: 'delivered' });

    await ok(admin, 'PATCH', `/admin/couriers/${near.id}`, { cashLimit: 500_000 });
    const before = { courier: await balance(near.token), shop: await shopBalance() };
    const o = await ready();
    const task = await take(near);
    expect(task).toMatchObject({ payAtPickup: 0, collect: o.total });
    await step(near, task.id, { step: 'picked_up' });
    await step(near, task.id, { step: 'delivered' });
    const owes = o.subtotal + share(o.deliveryFee);
    expect(await balance(near.token)).toBe(before.courier - owes);
    expect(await shopBalance()).toBe(before.shop + o.subtotal - foodCommission(o.subtotal));

    const payload = { amount: owes, key: randomUUID() };
    await refused(citizen, 'POST', `/admin/couriers/${near.id}/settle`, payload, 403);
    expect(await ok<AdminCourier>(admin, 'POST', `/admin/couriers/${near.id}/settle`, payload)).toMatchObject({ balance: before.courier });
    expect(await ok<AdminCourier>(admin, 'POST', `/admin/couriers/${near.id}/settle`, payload)).toMatchObject({ balance: before.courier }); // a repeated tap
    await ok(admin, 'PATCH', `/admin/couriers/${near.id}`, { cashMode: 'pay_on_pickup' });
  });

  it('needs the customer’s four digits when the order is already paid', async () => {
    await ok(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000005', amount: 900_000, reason: 'رصيد تجربة' });
    const o = await ready({ payment: 'wallet' });
    const task = await take(near);
    expect(task).toMatchObject({ collect: 0, payAtPickup: 0, needsCode: true });
    await step(near, task.id, { step: 'picked_up' });
    await refused(near.token, 'POST', `/courier/tasks/${task.id}/step`, { step: 'delivered' }, 409, 'CODE_REQUIRED');
    const { code } = (await ok<{ delivery: DeliveryTask }>(citizen, 'GET', `/orders/${o.id}/delivery`)).delivery;
    await refused(near.token, 'POST', `/courier/tasks/${task.id}/step`, { step: 'delivered', code: String((Number(code) + 1) % 10_000).padStart(4, '0') }, 400);
    const before = await balance(near.token);
    await step(near, task.id, { step: 'delivered', code });
    expect(await balance(near.token)).toBe(before + o.deliveryFee - share(o.deliveryFee));
  });

  it('buys for the customer: one request per key, a budget, and a bill above it needs a yes', async () => {
    const stranger = await login(h.app, '0944000777');
    const errand = { citySlug: 'salamiyah', type: 'buy_for_me', pickup: { text: 'سوق الهال', location: { lat: shop.lat, lng: shop.lng } }, dropoff: { text: 'الحي الشمالي', location: door }, itemDescription: 'كيلو بندورة وربطة خبز' };
    await refused(stranger, 'POST', '/deliveries', errand, 400); // no budget
    await refused(stranger, 'POST', '/deliveries', { ...errand, budget: DEFAULT_DELIVERY_SETTINGS.newCustomerBudget + 1 }, 409, 'BUDGET_LIMIT');

    const quote = await ok<ErrandQuote>(citizen, 'POST', '/deliveries/quote', { citySlug: 'salamiyah', pickup: errand.pickup.location, dropoff: door });
    expect(quote).toMatchObject({ deliverable: true, maxBudget: DEFAULT_DELIVERY_SETTINGS.maxBudget, nearby: 2 });
    const before = { me: await balance(citizen), courier: await balance(near.token) };
    const body = { ...errand, budget: 50_000, payment: 'wallet', key: randomUUID() };
    const [a, b] = await Promise.all([ok<DeliveryTask>(citizen, 'POST', '/deliveries', body, 201), ok<DeliveryTask>(citizen, 'POST', '/deliveries', body, 201)]);
    expect(a.id).toBe(b.id);
    expect(a).toMatchObject({ status: 'requested', fee: quote.fee, collect: 0, budget: 50_000 });
    expect(await balance(citizen)).toBe(before.me - quote.fee - 50_000);

    const task = await take(near);
    expect(task).toMatchObject({ id: a.id, shop: null, budget: 50_000 });
    await refused(near.token, 'POST', `/courier/tasks/${a.id}/step`, { step: 'picked_up' }, 409); // no bill yet
    await ok(near.token, 'POST', `/courier/tasks/${a.id}/receipt`, { amount: 60_000 });
    await refused(near.token, 'POST', `/courier/tasks/${a.id}/step`, { step: 'picked_up' }, 409);
    await refused(near.token, 'POST', `/deliveries/${a.id}/receipt`, { approve: true }, 403);
    expect(await ok<DeliveryTask>(citizen, 'POST', `/deliveries/${a.id}/receipt`, { approve: true })).toMatchObject({ receipt: { amount: 60_000, pending: false }, budget: 60_000 });
    await refused(citizen, 'POST', `/deliveries/${a.id}/cancel`, undefined, 409, 'ALREADY_BOUGHT');
    await step(near, a.id, { step: 'picked_up' });
    await step(near, a.id, { step: 'delivered', code: a.code! });
    expect(await balance(citizen)).toBe(before.me - quote.fee - 60_000);
    expect(await balance(near.token)).toBe(before.courier + 60_000 + quote.fee - share(quote.fee));
  });

  it('gives the money back when an errand is cancelled, and finds someone else when the courier drops it', async () => {
    const before = await balance(citizen);
    const body = { citySlug: 'salamiyah', type: 'document', pickup: { text: 'البلدية', location: { lat: shop.lat, lng: shop.lng } }, dropoff: { text: 'الحي الشمالي', location: door }, itemDescription: 'أوراق', payment: 'wallet' };
    const t = await ok<DeliveryTask>(citizen, 'POST', '/deliveries', body, 201);
    await take(near);
    await ok(near.token, 'POST', `/courier/tasks/${t.id}/drop`, { reason: 'ثقب الإطار' });
    expect((await home(near)).offers).toEqual([]); // not asked again for this one
    await take(far);
    expect(await ok<DeliveryTask>(citizen, 'POST', `/deliveries/${t.id}/cancel`, { reason: 'لم أعد أحتاجها' })).toMatchObject({ status: 'cancelled' });
    expect(await balance(citizen)).toBe(before);
    expect((await home(far)).tasks).toEqual([]);
  });

  it('leaves a failed handover to the desk: refund the customer and pay the trip', async () => {
    const before = await balance(citizen);
    const o = await ready({ payment: 'wallet' });
    const task = await take(near);
    await step(near, task.id, { step: 'picked_up' });
    await step(near, task.id, { step: 'arrived_dropoff' });
    await refused(near.token, 'POST', `/courier/tasks/${task.id}/step`, { step: 'failed' }, 400);
    await refused(near.token, 'POST', `/courier/tasks/${task.id}/step`, { step: 'failed', reason: 'no_answer' }, 409, 'TOO_EARLY');
    await h.db.update(deliveryTasks).set({ arrivedDropoffAt: new Date(Date.now() - 6 * 60_000) }).where(eq(deliveryTasks.id, task.id));
    await step(near, task.id, { step: 'failed', reason: 'no_answer' });
    expect((await ok<Order>(citizen, 'GET', `/orders/${o.id}`)).status).toBe('out_for_delivery');
    const failed = await ok<Page<AdminDelivery>>(admin, 'GET', '/admin/deliveries?filter=failed');
    expect(failed.items.find((d) => d.id === task.id)).toMatchObject({ failReason: 'no_answer' });

    const earned = await balance(near.token);
    await refused(merchant, 'POST', `/admin/deliveries/${task.id}/resolve`, { outcome: 'returned' }, 403);
    await ok(admin, 'POST', `/admin/deliveries/${task.id}/resolve`, { outcome: 'returned', payCourier: true });
    expect((await ok<Order>(citizen, 'GET', `/orders/${o.id}`)).status).toBe('cancelled');
    expect(await balance(citizen)).toBe(before);
    expect(await balance(near.token)).toBe(earned + o.deliveryFee - share(o.deliveryFee));
  });

  it('lets the shop bring an order itself, with its own people', async () => {
    const o = await place();
    await refused(merchant, 'PUT', `/merchant/businesses/${shop.id}/orders/${o.id}/delivery`, { provider: 'shop' }, 409);
    await move(o.id, 'accepted');
    await drain();
    const url = `/merchant/businesses/${shop.id}/orders/${o.id}/delivery`;
    await refused(merchant, 'PUT', url, { provider: 'shop', courierId: near.id }, 400); // not of this shop
    await refused(citizen, 'PUT', url, { provider: 'shop' }, 403);
    const [me] = await h.db.select({ id: users.id }).from(users).where(eq(users.phone, '+963900000002'));
    const t = await ok<DeliveryTask>(merchant, 'PUT', url, { provider: 'shop', courierId: me!.id });
    expect(t).toMatchObject({ provider: 'shop', status: 'assigned' });

    const mine = await ok<CourierHome>(merchant, 'GET', '/courier');
    expect(mine).toMatchObject({ courier: null, tasks: [{ id: t.id, payAtPickup: 0, commission: 0 }] });
    await ok(merchant, 'POST', '/courier/ping', { lat: shop.lat, lng: shop.lng });
    expect((await ok<DeliveryTask>(citizen, 'GET', `/deliveries/${t.id}`)).courier!.location).toEqual({ lat: shop.lat, lng: shop.lng });
    const before = await shopBalance();
    await ok(merchant, 'POST', `/courier/tasks/${t.id}/step`, { step: 'picked_up' });
    await ok(merchant, 'POST', `/courier/tasks/${t.id}/step`, { step: 'delivered' });
    expect((await ok<Order>(citizen, 'GET', `/orders/${o.id}`)).status).toBe('delivered');
    expect(await shopBalance()).toBe(before - foodCommission(o.subtotal));
  });

  it('lets staff hand a delivery to someone by name, or cancel it', async () => {
    const o = await ready();
    expect((await home(near)).offers).toHaveLength(1);
    await ok(admin, 'POST', `/admin/orders/${o.id}/reassign`, { phone: '0955000222' }, 204);
    expect((await home(near)).offers).toEqual([]);
    const task = (await home(far)).tasks[0]!;
    expect(task).toMatchObject({ orderId: o.id, status: 'assigned' });
    await ok(admin, 'POST', `/admin/deliveries/${task.id}/assign`, { courierId: near.id });
    expect((await home(far)).tasks).toEqual([]);
    await refused(admin, 'POST', `/admin/deliveries/${task.id}/cancel`, { reason: 'تجربة' }, 409, 'HAS_ORDER');
    await step(near, task.id, { step: 'picked_up' });
    await step(near, task.id, { step: 'delivered' });
  });

  it('takes orders for later, never outside the shop’s hours, and clears the ones nobody answers', async () => {
    await refused(citizen, 'POST', '/orders', { businessId: shop.id, fulfillment: 'pickup', items: [{ productId: dish.id, quantity: 1 }], scheduledFor: new Date(Date.now() + 10 * 60_000) }, 400);
    const later = await place({ scheduledFor: new Date(Date.now() + 3 * 3_600_000) });
    expect(later.scheduledFor).not.toBeNull();
    await move(later.id, 'accepted');
    await drain();
    expect((await home(near)).offers).toEqual([]); // the search starts shortly before its time
    const [waiting] = await h.db.select({ at: deliveryTasks.dispatchAt }).from(deliveryTasks).where(eq(deliveryTasks.orderId, later.id));
    expect(waiting!.at.getTime()).toBeGreaterThan(Date.now() + 2 * 3_600_000);

    const late = await place();
    await h.db.update(orders).set({ createdAt: sql`now() - interval '30 minutes'` }).where(eq(orders.id, late.id));
    expect(await h.app.get(DeliveryService).cancelUnanswered()).toBe(1);
    expect((await ok<Order>(citizen, 'GET', `/orders/${late.id}`)).status).toBe('cancelled');

    const tomorrow = new Date(Date.now() + 86_400_000 + 3 * 3_600_000).getUTCDay(); // in Salamiyah
    await h.db.update(businesses).set({ openingHours: [{ day: tomorrow, open: '10:00', close: '11:00' }] }).where(eq(businesses.id, shop.id));
    const closed = await call(citizen, 'POST', '/orders', { businessId: shop.id, fulfillment: 'pickup', items: [{ productId: dish.id, quantity: 1 }] });
    expect(closed.statusCode).toBe(409);
    expect(closed.json<{ error: { code: string; details: { opensAt: string } } }>().error).toMatchObject({ code: 'CLOSED', details: { opensAt: expect.stringMatching(/T07:00:00/) } });
    await h.db.update(businesses).set({ openingHours: [] }).where(eq(businesses.id, shop.id));
  });

  it('accepts one order at a time from a number nobody confirmed', async () => {
    const made = await h.app.inject({ method: 'POST', url: '/api/v1/auth/password/register', payload: { phone: '0933000999', password: 'qamar-2027', name: 'رنا' } });
    const token = made.json<{ accessToken: string }>().accessToken;
    const first = await place({}, token);
    expect(first).toMatchObject({ customerVerified: false });
    await refused(token, 'POST', '/orders', { businessId: shop.id, fulfillment: 'pickup', items: [{ productId: dish.id, quantity: 1 }] }, 409, 'UNVERIFIED_LIMIT');
    await move(first.id, 'cancelled', token);
    await place({ fulfillment: 'pickup' }, token);
  });

  it('keeps the desk’s rules: settings, and a courier who is stopped gets nothing', async () => {
    const s = await ok<typeof DEFAULT_DELIVERY_SETTINGS>(admin, 'GET', '/admin/delivery-settings');
    expect(s).toEqual(DEFAULT_DELIVERY_SETTINGS);
    await ok(admin, 'PUT', '/admin/delivery-settings', { ...s, offerSeconds: 45 });
    await refused(citizen, 'PUT', '/admin/delivery-settings', s, 403);
    await ok(admin, 'PATCH', `/admin/couriers/${near.id}`, { status: 'suspended', note: 'مخالفة' });
    await refused(near.token, 'POST', '/courier/ping', { ...near.at, online: true }, 403);
    const o = await ready();
    expect((await home(near)).offers).toEqual([]);
    const [offer] = (await home(far)).offers;
    expect(offer!.secondsLeft).toBeGreaterThan(30);
    await ok(admin, 'POST', `/admin/orders/${o.id}/cancel`, { reason: 'تجربة' }, 204);
    expect((await home(far)).offers).toEqual([]);
    const list = await ok<AdminCourier[]>(admin, 'GET', '/admin/couriers');
    expect(list.find((c) => c.userId === near.id)).toMatchObject({ status: 'suspended', online: false, note: 'مخالفة' });
  });
});
