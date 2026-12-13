import type { BusinessSummary, CommissionSettings, Order, Page, Product, WalletOverview } from '@dari/contracts';
import { DEFAULT_COMMISSION_SETTINGS } from '@dari/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { walletAccounts } from '../src/infrastructure/database/schema';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';

/** Orders and Dari's income (docs/SUPER_APP.md §3): wallet checkout, refunds, commissions. */
describe('order money (e2e)', () => {
  let h: Harness;
  let citizen: string;
  let merchant: string;
  let admin: string;
  let restaurant: BusinessSummary;
  let dish: Product;
  const call = (token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const balance = async (token: string) => (await call(token, 'GET', '/wallet')).json<WalletOverview>().balance;
  const businessBalance = async () => {
    const [row] = await h.db.select().from(walletAccounts).where(and(eq(walletAccounts.ownerType, 'business'), eq(walletAccounts.ownerId, restaurant.id)));
    return row?.balance ?? 0;
  };
  const order = (payment: 'cash' | 'wallet', quantity = 2) =>
    call(citizen, 'POST', '/orders', { businessId: restaurant.id, fulfillment: 'pickup', items: [{ productId: dish.id, quantity }], payment });
  const complete = async (id: string) => {
    for (const s of ['accepted', 'preparing', 'ready', 'picked_up']) expect((await call(merchant, 'PATCH', `/orders/${id}/status`, { status: s })).statusCode).toBe(200);
    return (await call(citizen, 'GET', `/orders/${id}`)).json<Order>();
  };

  beforeAll(async () => {
    h = await createHarness();
    [citizen, merchant, admin] = await Promise.all([loginAs(h.app, 'citizen'), loginAs(h.app, 'merchant'), loginAs(h.app, 'admin')]);
    const items = (await h.app.inject({ method: 'GET', url: '/api/v1/businesses?city=salamiyah&vertical=food&limit=50' })).json<Page<BusinessSummary>>().items;
    restaurant = items.find((b) => b.name === 'مطعم الشام')!;
    dish = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${restaurant.id}/products` })).json<Product[]>().find((p) => p.options.every((g) => g.min === 0))!;
  });
  afterAll(() => h.close());

  it('refuses a wallet order the balance cannot cover', async () => {
    const res = await order('wallet');
    expect(res.statusCode).toBe(409);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('holds a wallet payment, refunds it on cancel, and splits it on completion', async () => {
    await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000005', amount: 200_000, reason: 'رصيد تجربة' });
    const placed = (await order('wallet')).json<Order>();
    expect(placed.payment).toBe('wallet');
    expect(await balance(citizen)).toBe(200_000 - placed.total);
    expect((await call(citizen, 'PATCH', `/orders/${placed.id}/status`, { status: 'cancelled' })).statusCode).toBe(200);
    expect(await balance(citizen)).toBe(200_000);

    const paid = (await order('wallet')).json<Order>();
    const done = await complete(paid.id);
    const commission = Math.round((paid.subtotal * DEFAULT_COMMISSION_SETTINGS.byVertical.food!) / 10000);
    expect(done.commission).toBe(commission);
    expect(await balance(citizen)).toBe(200_000 - paid.total);
    expect(await businessBalance()).toBe(paid.total - commission);
  });

  it('turns a cash order commission into a debt on the business wallet, at the admin rate', async () => {
    const rates: CommissionSettings = { ...DEFAULT_COMMISSION_SETTINGS, byBusiness: { [restaurant.id]: 800 } };
    expect((await call(admin, 'PUT', '/admin/wallet/commissions', rates)).statusCode).toBe(200);
    const before = await businessBalance();
    const cash = (await order('cash', 1)).json<Order>();
    const done = await complete(cash.id);
    expect(done.commission).toBe(Math.round((cash.subtotal * 800) / 10000));
    expect(await businessBalance()).toBe(before - done.commission);
    const summary = (await call(admin, 'GET', '/admin/wallet/summary')).json<{ revenue: number }>();
    expect(summary.revenue).toBeGreaterThanOrEqual(done.commission);
  });
});
