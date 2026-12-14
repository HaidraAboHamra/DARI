import type { BusinessBilling, FinanceOverview, LedgerEntry, SubscriptionRequest } from '@dari/contracts';
import { monthOf } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';
import { businessByName } from './helpers/lookup';

/** Merchant asks for a plan or add-on → Dari staff approve with payment → service works, money hits the ledger. */
describe('merchant subscriptions & paid services (e2e)', () => {
  let h: Harness;
  let admin: string;
  let merchant: string;
  let citizen: string;
  let sales: string;
  let support: string;
  let biz: { id: string; slug: string };
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, token: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const billing = async () => (await call('GET', `/merchant/businesses/${biz.id}/billing`, merchant)).json<BusinessBilling>();

  beforeAll(async () => {
    h = await createHarness();
    [admin, merchant, citizen] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'merchant'), loginAs(h.app, 'citizen')]);
    biz = await businessByName(h.app, 'مطعم الشام');
    const staff = async (phone: string, role: string) => {
      const me = (await call('GET', '/me', await login(h.app, phone))).json<{ id: string }>();
      expect((await h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${me.id}/role`, headers: auth(admin), payload: { role } })).statusCode).toBe(200);
      return login(h.app, phone);
    };
    [sales, support] = [await staff('0900000071', 'sales'), await staff('0900000072', 'support')];
  });
  afterAll(() => h.close());

  it('shows the catalog of services and what the plan includes', async () => {
    const b = await billing();
    expect(b.subscription.effectivePlan).toBe('free');
    expect(b.services.find((s) => s.service === 'broadcasts')).toMatchObject({ service: 'broadcasts', source: null, state: 'available', addonExpiresAt: null, adminSwitch: null });
    expect((await call('GET', `/merchant/businesses/${biz.id}/billing`, citizen)).statusCode).toBe(403);
  });

  it('a merchant requests an add-on; duplicates and plan-included services are refused', async () => {
    const res = await call('POST', `/merchant/businesses/${biz.id}/billing/requests`, merchant, { kind: 'addon', service: 'broadcasts', months: 2, note: 'لرمضان' });
    expect(res.statusCode).toBe(201);
    expect(res.json<SubscriptionRequest>()).toMatchObject({ status: 'pending', service: 'broadcasts', months: 2, suggestedAmount: 100_000 });
    expect((await call('POST', `/merchant/businesses/${biz.id}/billing/requests`, merchant, { kind: 'addon', service: 'broadcasts', months: 1 })).statusCode).toBe(409);
    // Staff were told.
    const inbox = (await call('GET', '/me/notifications', sales)).json<{ items: { type: string }[] }>();
    expect(inbox.items.some((n) => n.type === 'subscription.requested')).toBe(true);
  });

  it('broadcasts stay locked until staff approve; approving records income in the ledger', async () => {
    const send = () => call('POST', `/merchant/businesses/${biz.id}/broadcasts`, merchant, { title: 'عرض', body: 'خصم اليوم على المشاوي' });
    expect((await send()).json().error.code).toBe('PLAN_FEATURE');

    // Support staff help people but do not touch subscriptions.
    expect((await call('GET', '/admin/subscription-requests?status=pending', support)).statusCode).toBe(403);
    const [req] = (await call('GET', '/admin/subscription-requests?status=pending', sales)).json<SubscriptionRequest[]>();
    expect(req!.business.id).toBe(biz.id);
    expect((await call('POST', `/admin/subscription-requests/${req!.id}/approve`, support, { amount: 100_000, method: 'cash' })).statusCode).toBe(403);
    const ok = await call('POST', `/admin/subscription-requests/${req!.id}/approve`, sales, { amount: 90_000, method: 'mobile_wallet', reference: 'SYR-1' });
    expect(ok.json<SubscriptionRequest>()).toMatchObject({ status: 'approved' });
    expect((await call('POST', `/admin/subscription-requests/${req!.id}/approve`, sales, { amount: 1, method: 'cash' })).statusCode).toBe(409);

    expect((await send()).statusCode).toBe(201);
    const b = await billing();
    expect(b.services.find((s) => s.service === 'broadcasts')!.source).toBe('addon');
    expect(b.payments[0]).toMatchObject({ service: 'broadcasts', plan: null, amount: 90_000, months: 2 });

    const ledger = (await call('GET', `/admin/team/ledger?month=${monthOf(new Date())}`, admin)).json<LedgerEntry[]>();
    expect(ledger.some((e) => e.amount === 90_000 && e.category === 'subscriptions' && e.source === 'subscription')).toBe(true);
    const merchantInbox = (await call('GET', '/me/notifications', merchant)).json<{ items: { type: string }[] }>();
    expect(merchantInbox.items.some((n) => n.type === 'subscription.decided')).toBe(true);
  });

  it('plan requests can be declined with a reason, or cancelled by the owner', async () => {
    const r1 = (await call('POST', `/merchant/businesses/${biz.id}/billing/requests`, merchant, { kind: 'plan', plan: 'pro', months: 1 })).json<SubscriptionRequest>();
    expect((await call('POST', `/admin/subscription-requests/${r1.id}/decline`, sales, { note: 'لم يصل التحويل' })).json<SubscriptionRequest>()).toMatchObject({ status: 'declined', decisionNote: 'لم يصل التحويل' });
    const r2 = (await call('POST', `/merchant/businesses/${biz.id}/billing/requests`, merchant, { kind: 'plan', plan: 'business', months: 3 })).json<SubscriptionRequest>();
    expect((await call('DELETE', `/merchant/businesses/${biz.id}/billing/requests/${r2.id}`, merchant)).statusCode).toBe(204);
    expect((await billing()).requests.map((r) => r.status).slice(0, 2)).toEqual(['cancelled', 'declined']);
  });

  it('staff activate a featured ad directly; it counts as ads income and lifts the business', async () => {
    const res = await call('POST', `/admin/businesses/${biz.id}/addons`, sales, { service: 'featured', months: 1, amount: 50_000, method: 'cash' });
    expect(res.statusCode).toBe(201);
    const page = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/by-slug/${encodeURIComponent(biz.slug)}` })).json<{ isFeatured: boolean }>();
    expect(page.isFeatured).toBe(true);
    const ledger = (await call('GET', `/admin/team/ledger?month=${monthOf(new Date())}`, admin)).json<LedgerEntry[]>();
    expect(ledger.some((e) => e.amount === 50_000 && e.category === 'ads')).toBe(true);
    expect((await call('GET', '/admin/team/overview', admin)).json<FinanceOverview>().cashOnHand).toBeGreaterThanOrEqual(140_000);
  });
});
