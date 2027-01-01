import { randomUUID } from 'node:crypto';
import {
  type AdminLoyaltyStats,
  type BusinessSummary,
  type Coupon,
  type Deal,
  DEFAULT_COMMISSION_SETTINGS,
  DEFAULT_LOYALTY_SETTINGS,
  type LoyaltyOverview,
  type LoyaltySettings,
  MAX_SAVED_ADDRESSES,
  type Order,
  type OrderQuote,
  type Page,
  pointsFor,
  type Product,
  type SavedAddress,
  type WalletOverview,
} from '@dari/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { businesses, loyaltyAccounts, users, walletAccounts } from '../src/infrastructure/database/schema';
import { LoyaltyService } from '../src/modules/loyalty/loyalty.service';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** What brings customers back (docs/DELIVERY.md): saved addresses, offers, points and «داري بلس». */
describe('offers, points and «داري بلس» (e2e)', () => {
  let h: Harness;
  let admin: string;
  let citizen: string;
  let merchant: string;
  let shop: BusinessSummary;
  let dish: Product;
  let door: { lat: number; lng: number };

  const call = (token: string | null, method: Method, url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, ...(token && { headers: auth(token) }), ...(payload && { payload }) });
  const ok = async <T>(token: string | null, method: Method, url: string, payload?: object, status = 200): Promise<T> => {
    const res = await call(token, method, url, payload);
    expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
    return res.body ? res.json<T>() : (undefined as T);
  };
  const refused = async (token: string, method: Method, url: string, payload: object | undefined, status: number, code?: string) => {
    const res = await call(token, method, url, payload);
    expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
    if (code) expect(res.json<{ error: { code: string } }>().error.code).toBe(code);
  };
  const balance = async (token: string) => (await ok<WalletOverview>(token, 'GET', '/wallet')).balance;
  const shopBalance = async () => {
    const [row] = await h.db.select({ b: walletAccounts.balance }).from(walletAccounts).where(and(eq(walletAccounts.ownerType, 'business'), eq(walletAccounts.ownerId, shop.id)));
    return row?.b ?? 0;
  };
  const fund = (phone: string, amount: number) => ok(admin, 'POST', '/admin/wallet/adjust', { phone, amount, reason: 'رصيد تجربة' });
  const cart = (o: object = {}) => ({ businessId: shop.id, fulfillment: 'delivery', items: [{ productId: dish.id, quantity: 2 }], ...o });
  const quote = (token: string | null, o: object = {}) => ok<OrderQuote>(token, 'POST', '/orders/quote', { ...cart(), location: door, ...o });
  const place = (token: string, o: object = {}) => ok<Order>(token, 'POST', '/orders', { ...cart(), address: { text: 'الحي الشمالي، بناء 4', location: door }, ...o }, 201);
  const finish = async (id: string, steps: string[]) => {
    for (const status of steps) await ok<Order>(merchant, 'PATCH', `/orders/${id}/status`, { status });
  };
  const PICKED = ['accepted', 'preparing', 'ready', 'picked_up'];
  const commission = (goods: number) => Math.round((goods * DEFAULT_COMMISSION_SETTINGS.byVertical.food!) / 10_000);

  beforeAll(async () => {
    h = await createHarness();
    [citizen, merchant, admin] = await Promise.all([loginAs(h.app, 'citizen'), loginAs(h.app, 'merchant'), loginAs(h.app, 'admin')]);
    const items = (await ok<Page<BusinessSummary>>(null, 'GET', '/businesses?city=salamiyah&vertical=food&limit=50')).items;
    shop = items.find((b) => b.name === 'مطعم الشام')!;
    const [pin] = await h.db.select({ lat: businesses.lat, lng: businesses.lng }).from(businesses).where(eq(businesses.id, shop.id));
    door = { lat: pin!.lat! - 0.004, lng: pin!.lng! };
    dish = (await ok<Product[]>(null, 'GET', `/businesses/${shop.id}/products`)).find((p) => p.options.every((g) => g.min === 0) && p.stock === null)!;
  });
  afterAll(() => h.close());

  it('keeps addresses: the first one is the default, and there is only one default', async () => {
    const home = { label: 'البيت', place: { text: 'الحي الشمالي، بناء 4', location: door, contactPhone: '0944111222' } };
    expect(await ok<SavedAddress[]>(citizen, 'POST', '/me/addresses', home, 201)).toMatchObject([{ label: 'البيت', isDefault: true, place: { contactPhone: '+963944111222' } }]);
    const two = await ok<SavedAddress[]>(citizen, 'POST', '/me/addresses', { label: 'العمل', place: { text: 'السوق، فوق الصيدلية' }, isDefault: true }, 201);
    expect(two.map((a) => [a.label, a.isDefault])).toEqual([['العمل', true], ['البيت', false]]);

    const mine = two.find((a) => a.label === 'البيت')!;
    await refused(merchant, 'PUT', `/me/addresses/${mine.id}`, home, 404);
    await ok(merchant, 'DELETE', `/me/addresses/${mine.id}`);
    expect(await ok<SavedAddress[]>(citizen, 'PUT', `/me/addresses/${mine.id}`, { ...home, label: 'بيت الأهل', isDefault: true })).toMatchObject([{ label: 'بيت الأهل', isDefault: true }, { label: 'العمل', isDefault: false }]);
    await refused(citizen, 'POST', '/me/addresses', { label: '', place: { text: 'x' } }, 400);
    expect((await ok<{ savedAddresses: unknown[] }>(citizen, 'GET', '/me/export')).savedAddresses).toHaveLength(2);

    for (let i = two.length; i < MAX_SAVED_ADDRESSES; i++) await ok(citizen, 'POST', '/me/addresses', { label: `مكان ${i}`, place: { text: 'حي آخر في المدينة' } }, 201);
    await refused(citizen, 'POST', '/me/addresses', home, 409, 'TOO_MANY_ADDRESSES');
    expect(await ok<SavedAddress[]>(citizen, 'DELETE', `/me/addresses/${mine.id}`)).toHaveLength(MAX_SAVED_ADDRESSES - 1);
  });

  it('shows what sells below its usual price, and ends the offer when the price goes back up', async () => {
    const url = `/merchant/businesses/${shop.id}/products/${dish.id}`;
    await refused(merchant, 'PATCH', url, { compareAt: dish.price }, 400);
    expect(await ok<Product>(merchant, 'PATCH', url, { compareAt: dish.price * 2 })).toMatchObject({ price: dish.price, compareAt: dish.price * 2 });
    const deals = await ok<Deal[]>(null, 'GET', '/deals?city=salamiyah');
    expect(deals[0]).toMatchObject({ product: { id: dish.id, compareAt: dish.price * 2 }, business: { id: shop.id } });
    // Nothing else about the product touches the offer.
    expect(await ok<Product>(merchant, 'PATCH', url, { isFeatured: true, isAvailable: true })).toMatchObject({ compareAt: dish.price * 2 });
    expect(await ok<Product>(merchant, 'PATCH', url, { price: dish.price * 2 })).toMatchObject({ compareAt: null });
    await ok<Product>(merchant, 'PATCH', url, { price: dish.price });
    expect((await ok<Deal[]>(null, 'GET', '/deals?city=salamiyah')).some((d) => d.product.id === dish.id)).toBe(false);
  });

  it('prices the cart before ordering, for visitors too, and says what stops it', async () => {
    const seen = await quote(null);
    expect(seen).toMatchObject({ subtotal: dish.price * 2, discount: 0, problem: null, isOpen: true, walletBalance: null, points: 0, plusWouldSave: 0 });
    expect(seen.deliveryFee).toBeGreaterThan(0);
    expect(seen.total).toBe(seen.subtotal + seen.deliveryFee);
    expect(seen.etaMinutes).toBeGreaterThan(0);
    expect(await quote(null, { fulfillment: 'pickup' })).toMatchObject({ total: dish.price * 2, deliveryFee: 0, distanceKm: null });
    expect((await quote(null, { location: { lat: door.lat + 1, lng: door.lng } })).problem).toMatchObject({ code: 'OUT_OF_RANGE' });
    expect((await quote(null, { items: [{ productId: randomUUID(), quantity: 1 }] })).problem).toMatchObject({ code: 'PRODUCT_UNAVAILABLE' });
    expect((await quote(null, { couponCode: 'NOSUCH' })).couponError).toBeTruthy();

    // A free-delivery amount: how much is missing, then the gift itself.
    await h.db.update(businesses).set({ freeDeliveryOver: dish.price * 3 }).where(eq(businesses.id, shop.id));
    expect(await quote(null)).toMatchObject({ addForFree: dish.price, deliveryOffer: null });
    expect(await quote(null, { items: [{ productId: dish.id, quantity: 3 }] })).toMatchObject({ addForFree: null, deliveryFee: 0, deliveryWas: seen.deliveryFee, deliveryOffer: 'shop' });
    await h.db.update(businesses).set({ freeDeliveryOver: null }).where(eq(businesses.id, shop.id));

    const o = await place(citizen);
    expect(o).toMatchObject({ total: seen.total, deliveryFee: seen.deliveryFee, deliveryOffer: null });
    await ok(citizen, 'PATCH', `/orders/${o.id}/status`, { status: 'cancelled' });

    const [{ openingHours }] = (await h.db.select({ openingHours: businesses.openingHours }).from(businesses).where(eq(businesses.id, shop.id))) as [{ openingHours: { day: number; open: string; close: string }[] }];
    const tomorrow = new Date(Date.now() + 27 * 3_600_000).getUTCDay();
    await h.db.update(businesses).set({ openingHours: [{ day: tomorrow, open: '10:00', close: '11:00' }] }).where(eq(businesses.id, shop.id));
    const closed = await quote(citizen);
    expect(closed).toMatchObject({ isOpen: false, problem: { code: 'CLOSED' } });
    expect(Date.parse(closed.opensAt!)).toBeGreaterThan(Date.now());
    await refused(citizen, 'POST', '/orders', { ...cart(), address: { text: 'الحي الشمالي' } }, 409, 'CLOSED');
    await h.db.update(businesses).set({ openingHours }).where(eq(businesses.id, shop.id));
  });

  it("lets Dari's own code work in every shop, once per customer, with Dari paying", async () => {
    const free = { code: 'hala', title: 'أول توصيلة علينا', kind: 'free_delivery', value: 0, perUser: 1, maxUses: 5 };
    await refused(merchant, 'POST', '/admin/codes', free, 403);
    const made = await ok<Coupon>(admin, 'POST', '/admin/codes', free, 201);
    expect(made).toMatchObject({ code: 'HALA', byDari: true, businessId: null });
    await refused(admin, 'POST', '/admin/codes', free, 409, 'DUPLICATE_CODE');
    expect((await ok<Coupon[]>(null, 'GET', '/codes')).map((c) => c.code)).toContain('HALA');

    const before = await quote(citizen);
    expect(before.codes.map((c) => c.code)).toContain('HALA');
    const seen = await quote(citizen, { couponCode: 'hala' });
    expect(seen).toMatchObject({ deliveryFee: 0, deliveryWas: before.deliveryFee, deliveryOffer: 'code', total: before.subtotal, coupon: { code: 'HALA' }, couponError: null });
    expect((await quote(citizen, { couponCode: 'hala', fulfillment: 'pickup' })).couponError).toContain('الاستلام');

    await h.db.update(businesses).set({ deliveryBy: 'shop' }).where(eq(businesses.id, shop.id));
    await fund('0900000005', 2_000_000);
    const [a, b] = await Promise.all([call(citizen, 'POST', '/orders', { ...cart(), address: { text: 'الحي الشمالي', location: door }, couponCode: 'HALA', payment: 'wallet' }), call(citizen, 'POST', '/orders', { ...cart(), address: { text: 'الحي الشمالي', location: door }, couponCode: 'HALA', payment: 'wallet' })]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    const o = [a, b].find((r) => r.statusCode === 201)!.json<Order>();
    expect([a, b].find((r) => r.statusCode === 409)!.json().error.code).toBe('COUPON_USED');
    expect(o).toMatchObject({ total: before.subtotal, deliveryFee: 0, deliveryOffer: 'code' });
    expect((await quote(citizen, { couponCode: 'hala' })).couponError).toContain('استخدمت');
    expect((await quote(citizen)).codes.map((c) => c.code)).not.toContain('HALA');

    // The shop brought it itself: it is paid for the delivery the customer got for free.
    const was = await shopBalance();
    await finish(o.id, ['accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered']);
    expect(await shopBalance()).toBe(was + before.subtotal + before.deliveryFee - commission(before.subtotal));
    await h.db.update(businesses).set({ deliveryBy: 'dari' }).where(eq(businesses.id, shop.id));

    const ten = await ok<Coupon>(admin, 'POST', '/admin/codes', { code: 'DARI10', title: 'عشرة بالمئة', kind: 'percent', value: 10 }, 201);
    const cut = await place(citizen, { couponCode: 'DARI10', fulfillment: 'pickup', address: undefined, payment: 'wallet' });
    expect(cut.discount).toBe(Math.floor(cut.subtotal / 10));
    const then = await shopBalance();
    await finish(cut.id, PICKED);
    expect(await shopBalance()).toBe(then + cut.subtotal - commission(cut.subtotal)); // the shop loses nothing
    await ok(admin, 'PATCH', `/admin/codes/${ten.id}`, { isActive: false }, 204);
    await refused(citizen, 'POST', '/orders', { ...cart({ fulfillment: 'pickup' }), couponCode: 'DARI10' }, 404);
  });

  it('gives points once for a completed order, and changes them to balance once', async () => {
    const settings: LoyaltySettings = { points: { enabled: true, earnEvery: 100, value: 5, minRedeem: 10 }, plus: { ...DEFAULT_LOYALTY_SETTINGS.plus, enabled: true, price: 40_000, days: 30, freeFrom: 0, maxPerOrder: 1_000, pointsTimes: 3 } };
    await refused(citizen, 'POST', '/loyalty/redeem', { points: 10, key: randomUUID() }, 409, 'LOYALTY_OFF');
    await refused(citizen, 'PUT', '/admin/loyalty/settings', settings, 403);
    expect(await ok<LoyaltySettings>(admin, 'PUT', '/admin/loyalty/settings', settings)).toEqual(settings);
    expect(await ok<LoyaltySettings>(null, 'GET', '/loyalty/terms')).toEqual(settings);

    const o = await place(citizen, { fulfillment: 'pickup', address: undefined });
    expect((await ok<LoyaltyOverview>(citizen, 'GET', '/loyalty')).points).toBe(0);
    await finish(o.id, PICKED);
    const earned = pointsFor(o.subtotal, settings, false);
    expect(earned).toBeGreaterThan(20);
    const mine = await ok<LoyaltyOverview>(citizen, 'GET', '/loyalty');
    expect(mine).toMatchObject({ points: earned, value: earned * 5, history: [{ kind: 'order', points: earned, memo: o.number }] });

    await refused(citizen, 'POST', '/loyalty/redeem', { points: 9, key: randomUUID() }, 409, 'MIN_POINTS');
    await refused(citizen, 'POST', '/loyalty/redeem', { points: earned + 1, key: randomUUID() }, 409, 'NOT_ENOUGH_POINTS');
    const before = await balance(citizen);
    const tap = { points: 20, key: randomUUID() };
    await Promise.all([ok(citizen, 'POST', '/loyalty/redeem', tap), ok(citizen, 'POST', '/loyalty/redeem', tap)]);
    expect(await balance(citizen)).toBe(before + 100);
    expect((await ok<LoyaltyOverview>(citizen, 'GET', '/loyalty')).points).toBe(earned - 20);
  });

  it('sells «داري بلس» once per tap, pays for deliveries, and renews it or says why not', async () => {
    const phone = '0955000999';
    const fan = await login(h.app, phone);
    const [{ id }] = (await h.db.select({ id: users.id }).from(users).where(eq(users.phone, '+963955000999'))) as [{ id: string }];
    const tap = { key: randomUUID(), autoRenew: true };
    await refused(fan, 'POST', '/loyalty/plus', tap, 409, 'INSUFFICIENT_BALANCE');
    await fund(phone, 100_000);
    const plain = await quote(fan);
    expect(plain.plusWouldSave).toBe(Math.min(plain.deliveryFee, 1_000));
    await Promise.all([ok(fan, 'POST', '/loyalty/plus', tap), ok(fan, 'POST', '/loyalty/plus', tap)]);
    expect(await balance(fan)).toBe(60_000);
    const until = async () => Date.parse((await ok<LoyaltyOverview>(fan, 'GET', '/loyalty')).plus.until!);
    const days = (n: number) => n * 86_400_000;
    expect(Math.abs((await until()) - Date.now() - days(30))).toBeLessThan(60_000);

    const seen = await quote(fan);
    expect(seen).toMatchObject({ deliveryFee: plain.deliveryFee - plain.plusWouldSave, deliveryWas: plain.deliveryFee, deliveryOffer: 'plus', plusWouldSave: 0, points: plain.points * 3 });
    expect(await place(fan)).toMatchObject({ total: seen.total, deliveryOffer: 'plus' });

    // Near its end it renews from the wallet, after what is left of it.
    const loyalty = h.app.get(LoyaltyService);
    const soon = () => h.db.update(loyaltyAccounts).set({ plusUntil: new Date(Date.now() + 30 * 60_000) }).where(eq(loyaltyAccounts.userId, id));
    await soon();
    await loyalty.renewDue();
    await loyalty.renewDue();
    expect(await balance(fan)).toBe(20_000);
    expect(Math.abs((await until()) - Date.now() - days(30) - 30 * 60_000)).toBeLessThan(60_000);

    await soon();
    await loyalty.renewDue();
    expect(await balance(fan)).toBe(20_000);
    expect((await ok<LoyaltyOverview>(fan, 'GET', '/loyalty')).plus).toMatchObject({ autoRenew: false });
    const inbox = await ok<Page<{ type: string; body: string }>>(fan, 'GET', '/me/notifications');
    expect(inbox.items[0]).toMatchObject({ type: 'loyalty.ended' });
    expect(await ok<AdminLoyaltyStats>(admin, 'GET', '/admin/loyalty')).toMatchObject({ subscribers: 1, renewing: 0, plusIncome: 80_000, redeemed: 100 });
  });
});
