import type { AdminCustomer, AdminOrderDetail, AdminOrderRow, BusinessSummary, ExecutiveOverview, LiveOps, Order, Page, Product, SupportSummary, SupportTicket, WalletOverview } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

/** The operations console: executive numbers, live desk, staff order actions, suspensions and the help desk. */
describe('operations console (e2e)', () => {
  let h: Harness;
  let admin: string;
  let merchant: string;
  let shopper: string;
  let agent: string;
  let restaurant: BusinessSummary;
  let dish: Product;
  const call = (token: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const order = async (payment: 'cash' | 'wallet' = 'cash') =>
    (await call(shopper, 'POST', '/orders', { businessId: restaurant.id, fulfillment: 'pickup', payment, items: [{ productId: dish.id, quantity: 1 }] })).json<Order>();

  beforeAll(async () => {
    h = await createHarness();
    [admin, merchant] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'merchant')]);
    shopper = await login(h.app, '0900000091');
    agent = await login(h.app, '0900000092');
    const items = (await h.app.inject({ method: 'GET', url: '/api/v1/businesses?city=salamiyah&vertical=food&limit=50' })).json<Page<BusinessSummary>>().items;
    restaurant = items.find((b) => b.name === 'مطعم الشام')!;
    dish = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${restaurant.id}/products` })).json<Product[]>().find((p) => p.options.every((g) => g.min === 0))!;
  });
  afterAll(() => h.close());

  it('reports the period against the one before, and only to those allowed', async () => {
    const done = await order();
    for (const s of ['accepted', 'preparing', 'ready', 'picked_up']) await call(merchant, 'PATCH', `/orders/${done.id}/status`, { status: s });
    const o = (await call(admin, 'GET', '/admin/overview?range=7d')).json<ExecutiveOverview>();
    expect(o.series).toHaveLength(7);
    expect(o.current.completed).toBeGreaterThanOrEqual(1);
    expect(o.current.gmv).toBeGreaterThanOrEqual(done.total);
    expect(o.current.revenue.total).toBe(o.current.revenue.orders + o.current.revenue.rides + o.current.revenue.subscriptions);
    expect((await call(admin, 'GET', '/admin/overview?from=2026-02-01&to=2026-01-01')).statusCode).toBe(400);
    expect((await call(merchant, 'GET', '/admin/overview')).statusCode).toBe(403);
    const live = (await call(admin, 'GET', '/admin/live')).json<LiveOps>();
    expect(live.counts).toHaveProperty('driversOnline');
    const csv = await call(admin, 'GET', '/admin/reports/orders?range=7d');
    expect(csv.json<{ columns: string[] }>().columns).toContain('عمولة داري');
  });

  it('lets staff find, cancel and compensate an order, refunding wallet money', async () => {
    await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000091', amount: 200_000, reason: 'رصيد تجربة' });
    const wallet = async () => (await call(shopper, 'GET', '/wallet')).json<WalletOverview>().balance;
    const before = await wallet();
    const o = await order('wallet');
    expect(await wallet()).toBe(before - o.total);

    const found = (await call(admin, 'GET', `/admin/orders?filter=active&q=${o.number}`)).json<Page<AdminOrderRow>>();
    expect(found.items.map((x) => x.id)).toContain(o.id);
    expect((await call(merchant, 'POST', `/admin/orders/${o.id}/cancel`, { reason: 'تجربة' })).statusCode).toBe(403);
    expect((await call(admin, 'POST', `/admin/orders/${o.id}/cancel`, { reason: 'المتجر مغلق' })).statusCode).toBe(204);
    expect(await wallet()).toBe(before);
    expect((await call(admin, 'POST', `/admin/orders/${o.id}/cancel`, { reason: 'مرة ثانية' })).statusCode).toBe(409);

    expect((await call(admin, 'POST', `/admin/orders/${o.id}/compensate`, { amount: o.total + 1, reason: 'أكثر من الطلب' })).statusCode).toBe(400);
    expect((await call(admin, 'POST', `/admin/orders/${o.id}/compensate`, { amount: 5_000, reason: 'اعتذار' })).statusCode).toBe(204);
    expect(await wallet()).toBe(before + 5_000);
    await call(admin, 'POST', '/admin/notes', { entityType: 'order', entityId: o.id, body: 'اتصلنا بالمتجر' });

    const detail = (await call(admin, 'GET', `/admin/orders/${o.id}`)).json<AdminOrderDetail>();
    expect(detail.status).toBe('cancelled');
    expect(detail.history.at(-1)?.reason).toContain('المتجر مغلق');
    expect(detail.money.some((m) => m.kind === 'refund')).toBe(true);
    expect(detail.staffNotes[0]?.body).toBe('اتصلنا بالمتجر');
    expect(detail.can.cancel).toBe(false);
  });

  it('suspends an account (signed out, cannot sign in) and reactivates it', async () => {
    const me = (await call(shopper, 'GET', '/me')).json<{ id: string }>();
    expect((await call(admin, 'POST', `/admin/customers/${me.id}/suspend`, { reason: 'طلبات وهمية' })).statusCode).toBe(204);
    const file = (await call(admin, 'GET', `/admin/customers/${me.id}`)).json<AdminCustomer>();
    expect(file.suspendedAt).not.toBeNull();
    expect(file.sessions.every((s) => !s.active)).toBe(true);
    await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: '0900000091' } });
    const denied = await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: '0900000091', code: '123456' } });
    expect(denied.statusCode).toBe(403);
    expect((await call(admin, 'POST', `/admin/customers/${me.id}/reactivate`)).statusCode).toBe(204);
    shopper = await login(h.app, '0900000091');
    expect((await call(shopper, 'GET', '/wallet')).statusCode).toBe(200);
  });

  it('runs a ticket from opening to resolution with private notes and a per-employee grant', async () => {
    const opened = (await call(shopper, 'POST', '/support/tickets', { category: 'safety', subject: 'سائق مسرع', body: 'كان يقود بسرعة كبيرة' })).json<SupportTicket>();
    expect([opened.priority, opened.status]).toEqual(['urgent', 'open']);
    expect((await call(agent, 'GET', '/admin/support/tickets')).statusCode).toBe(403);

    // Give a brand-new employee only the support desk.
    const agentId = (await call(agent, 'GET', '/me')).json<{ id: string }>().id;
    expect((await call(admin, 'PATCH', `/admin/users/${agentId}/access`, { role: 'staff', permissions: ['support.view', 'support.manage'] })).statusCode).toBe(200);
    agent = await login(h.app, '0900000092');
    expect((await call(agent, 'GET', '/admin/orders')).statusCode).toBe(403);

    await call(agent, 'POST', `/admin/support/tickets/${opened.id}/messages`, { body: 'راجعنا المشوار', internal: true });
    const answered = (await call(agent, 'POST', `/admin/support/tickets/${opened.id}/messages`, { body: 'نعتذر، أوقفنا السائق مؤقتاً' })).json<SupportTicket>();
    expect([answered.status, answered.assignee?.id]).toEqual(['waiting', agentId]);
    expect(answered.firstResponseAt).not.toBeNull();

    const seen = (await call(shopper, 'GET', `/support/tickets/${opened.id}`)).json<SupportTicket>();
    expect(seen.messages.map((m) => m.body)).toEqual(['كان يقود بسرعة كبيرة', 'نعتذر، أوقفنا السائق مؤقتاً']);
    expect(seen.messages[1]!.author.name).toBe('فريق داري');

    const resolved = (await call(agent, 'PATCH', `/admin/support/tickets/${opened.id}`, { status: 'resolved' })).json<SupportTicket>();
    expect(resolved.resolvedAt).not.toBeNull();
    const reopened = (await call(shopper, 'POST', `/support/tickets/${opened.id}/messages`, { body: 'ما زالت المشكلة' })).json<SupportTicket>();
    expect([reopened.status, reopened.resolvedAt]).toEqual(['open', null]);
    expect((await call(agent, 'GET', '/admin/support/summary')).json<SupportSummary>().agents.map((a) => a.id)).toContain(agentId);
    expect((await call(merchant, 'GET', `/support/tickets/${opened.id}`)).statusCode).toBe(404);
  });

  it('records every price change with the value before it', async () => {
    const pricing = (await h.app.inject({ method: 'GET', url: '/api/v1/cities/salamiyah/delivery-pricing' })).json<{ baseFee: number }>();
    await call(admin, 'PUT', '/admin/cities/salamiyah/delivery-pricing', { ...pricing, baseFee: pricing.baseFee + 1 });
    await call(admin, 'PUT', '/admin/cities/salamiyah/delivery-pricing', pricing);
    const log = (await call(admin, 'GET', '/admin/audit?action=settings.changed&limit=2')).json<{ changes: { before: { baseFee: number }; after: { baseFee: number } } }[]>();
    expect(log[0]!.changes.before.baseFee).toBe(pricing.baseFee + 1);
    expect(log[0]!.changes.after.baseFee).toBe(pricing.baseFee);
  });
});
