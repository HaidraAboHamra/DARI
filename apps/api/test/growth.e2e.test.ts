import { randomUUID } from 'node:crypto';
import type { BusinessSummary, BusinessWallet, Order, Page, Product, PromoBanner, ReferralOverview, Ride, WalletOverview, Withdrawal } from '@dari/contracts';
import { DEFAULT_REFERRAL_SETTINGS } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

/** Phase 4–5 (docs/SUPER_APP.md): withdrawals, invite rewards, promo banners, booking rides ahead. */
describe('growth (e2e)', () => {
  let h: Harness;
  let admin: string;
  let citizen: string;
  let merchant: string;
  let newcomer: string;
  let restaurant: BusinessSummary;
  const call = (token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const balance = async (token: string) => (await call(token, 'GET', '/wallet')).json<WalletOverview>().balance;

  beforeAll(async () => {
    h = await createHarness();
    [admin, citizen, merchant] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'citizen'), loginAs(h.app, 'merchant')]);
    newcomer = await login(h.app, '0900000081');
    const items = (await h.app.inject({ method: 'GET', url: '/api/v1/businesses?city=salamiyah&vertical=food&limit=50' })).json<Page<BusinessSummary>>().items;
    restaurant = items.find((b) => b.name === 'مطعم الشام')!;
  });
  afterAll(() => h.close());

  it('holds a withdrawal in escrow, returns it on rejection and pays it out', async () => {
    await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000081', amount: 50_000, reason: 'أرباح تجربة' });
    const ask = (amount: number) => call(newcomer, 'POST', '/wallet/withdrawals', { amount, channel: 'syriatel_cash', account: '0933 123 456' });
    expect((await ask(500_000)).json<{ error: { code: string } }>().error.code).toBe('INSUFFICIENT_BALANCE');
    const first = (await ask(20_000)).json<Withdrawal>();
    expect([first.status, first.account]).toEqual(['pending', '0933123456']);
    expect(await balance(newcomer)).toBe(30_000);

    expect((await call(citizen, 'POST', `/admin/withdrawals/${first.id}/pay`, {})).statusCode).toBe(403);
    expect((await call(admin, 'POST', `/admin/withdrawals/${first.id}/reject`, { reason: 'رقم الحساب خاطئ' })).statusCode).toBe(200);
    expect(await balance(newcomer)).toBe(50_000);

    const second = (await ask(15_000)).json<Withdrawal>();
    const paid = (await call(admin, 'POST', `/admin/withdrawals/${second.id}/pay`, { reference: 'OP-77' })).json<Withdrawal>();
    expect([paid.status, paid.reference]).toEqual(['paid', 'OP-77']);
    expect(await balance(newcomer)).toBe(35_000);
    expect((await call(admin, 'POST', `/admin/withdrawals/${second.id}/pay`, {})).statusCode).toBe(409);

    expect((await call(merchant, 'GET', `/businesses/${restaurant.id}/wallet`)).json<BusinessWallet>()).toHaveProperty('commission30d');
    expect((await call(citizen, 'GET', `/businesses/${restaurant.id}/wallet`)).statusCode).toBe(403);
  });

  it('rewards inviter and invitee once, when the newcomer completes a first order', async () => {
    const mine = (await call(citizen, 'GET', '/referrals/me')).json<ReferralOverview>();
    expect(mine.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect((await call(citizen, 'POST', '/referrals/redeem', { code: mine.code })).statusCode).toBe(400);

    const redeemed = (await call(newcomer, 'POST', '/referrals/redeem', { code: mine.code.toLowerCase() })).json<ReferralOverview>();
    expect([redeemed.redeemed, redeemed.canRedeem]).toEqual([{ code: mine.code, rewarded: false }, false]);
    expect((await call(newcomer, 'POST', '/referrals/redeem', { code: mine.code })).statusCode).toBe(409);

    const [inviterBefore, inviteeBefore] = [await balance(citizen), await balance(newcomer)];
    const dish = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${restaurant.id}/products` })).json<Product[]>().find((p) => p.options.every((g) => g.min === 0))!;
    const placed = (await call(newcomer, 'POST', '/orders', { businessId: restaurant.id, fulfillment: 'pickup', items: [{ productId: dish.id, quantity: 1 }] })).json<Order>();
    for (const s of ['accepted', 'preparing', 'ready', 'picked_up']) expect((await call(merchant, 'PATCH', `/orders/${placed.id}/status`, { status: s })).statusCode).toBe(200);

    expect(await balance(citizen)).toBe(inviterBefore + DEFAULT_REFERRAL_SETTINGS.inviterReward);
    expect(await balance(newcomer)).toBe(inviteeBefore + DEFAULT_REFERRAL_SETTINGS.inviteeReward);
    const after = (await call(citizen, 'GET', '/referrals/me')).json<ReferralOverview>();
    expect([after.invited, after.rewarded, after.earned]).toEqual([1, 1, DEFAULT_REFERRAL_SETTINGS.inviterReward]);
    expect((await call(admin, 'GET', '/admin/referrals')).json<{ rewarded: number }>().rewarded).toBeGreaterThanOrEqual(1);
  });

  it('shows live promo banners by placement and counts clicks', async () => {
    const made = await call(admin, 'POST', '/admin/promos', { placement: 'home', title: 'خصم الافتتاح', subtitle: '٢٠٪ على أول طلب', href: '/food', tone: 'gold' });
    expect(made.statusCode).toBe(201);
    const banner = made.json<PromoBanner>();
    await call(admin, 'POST', '/admin/promos', { placement: 'home', title: 'منتهي', endsAt: new Date(Date.now() - 60_000).toISOString() });
    const live = (await h.app.inject({ method: 'GET', url: '/api/v1/promos?placement=home' })).json<PromoBanner[]>();
    expect(live.map((p) => p.title)).toContain('خصم الافتتاح');
    expect(live.map((p) => p.title)).not.toContain('منتهي');
    expect((await h.app.inject({ method: 'POST', url: `/api/v1/promos/${banner.id}/click` })).statusCode).toBe(204);
    const all = (await call(admin, 'GET', '/admin/promos')).json<PromoBanner[]>();
    expect(all.find((p) => p.id === banner.id)).toMatchObject({ clicks: 1, impressions: 1 });
    expect((await call(citizen, 'POST', '/admin/promos', { placement: 'home', title: 'x' })).statusCode).toBe(403);
  });

  it('books a ride ahead, starts searching shortly before, and lets the rider cancel', async () => {
    const CENTRE = { lat: 35.0115, lng: 37.0522 };
    const EAST = { lat: 35.0135, lng: 37.0702 };
    const book = (minutes: number) =>
      call(newcomer, 'POST', '/rides', {
        city: 'salamiyah',
        pickup: { text: 'البيت', location: CENTRE },
        dropoff: { text: 'الكراج', location: EAST },
        vehicleType: 'truck',
        scheduledAt: new Date(Date.now() + minutes * 60_000).toISOString(),
        key: randomUUID(),
      });
    expect((await book(5)).statusCode).toBe(400);
    const later = (await book(120)).json<Ride>();
    expect(later.status).toBe('scheduled');
    expect((await call(newcomer, 'GET', '/rides/upcoming')).json<Ride[]>().map((r) => r.id)).toEqual([later.id]);
    // Booking ahead does not block riding now.
    expect((await call(newcomer, 'GET', '/rides/current')).json<{ ride: Ride | null }>().ride).toBeNull();

    const soon = (await book(60)).json<Ride>();
    await h.db.execute(sql`update rides set search_started_at = now() - interval '1 second' where id = ${soon.id}`);
    expect((await call(newcomer, 'GET', `/rides/${soon.id}`)).json<Ride>().status).toBe('searching');
    expect((await call(newcomer, 'POST', `/rides/${soon.id}/cancel`, { reason: 'تغيرت الخطة' })).statusCode).toBe(200);
    expect((await call(newcomer, 'POST', `/rides/${later.id}/cancel`, { reason: 'تغيرت الخطة' })).json<Ride>().status).toBe('cancelled');
  });
});
