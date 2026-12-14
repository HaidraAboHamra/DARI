import type { AuditRow, BillingAnalytics, BillingCatalog, BusinessBilling, MerchantServiceStatus, SubscriptionRequest } from '@dari/contracts';
import { DEFAULT_BILLING_CATALOG, priceFor } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName } from './helpers/lookup';

/**
 * The monetization engine: a staff-priced catalogue, bundles, free trials, temporary grants,
 * idempotent payments and subscription analytics — all decided by the backend.
 */
describe('merchant monetization (e2e)', () => {
  let h: Harness;
  let admin: string;
  let merchant: string;
  let citizen: string;
  let biz: { id: string; slug: string };
  const call = (token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const billing = async () => (await call(merchant, 'GET', `/merchant/businesses/${biz.id}/billing`)).json<BusinessBilling>();
  const status = async (service: string) => (await billing()).services.find((s) => s.service === service)!;
  const broadcast = () => call(merchant, 'POST', `/merchant/businesses/${biz.id}/broadcasts`, { title: 'عرض', body: 'خصم اليوم على المشاوي' });
  const payments = async () => (await h.db.execute<{ n: number }>(sql`select count(*)::int as n from plan_payments where business_id = ${biz.id}`)).rows[0]!.n;

  beforeAll(async () => {
    h = await createHarness();
    [admin, merchant, citizen] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'merchant'), loginAs(h.app, 'citizen')]);
    biz = await businessByName(h.app, 'مطعم الشام');
  });
  afterAll(() => h.close());

  it('serves the catalogue to staff only and prices cycles with their discount', async () => {
    expect((await call(citizen, 'GET', '/admin/billing/catalog')).statusCode).toBe(403);
    const cat = (await call(admin, 'GET', '/admin/billing/catalog')).json<BillingCatalog>();
    expect(cat.services.pos.monthlyPrice).toBe(DEFAULT_BILLING_CATALOG.services.pos.monthlyPrice);
    expect(priceFor({ monthlyPrice: 100_000, quarterlyDiscount: 5, annualDiscount: 15 }, 12)).toBe(1_020_000);
    expect(priceFor({ monthlyPrice: 100_000, quarterlyDiscount: 5, annualDiscount: 15 }, 2)).toBe(200_000);

    const b = await billing();
    expect(b.catalog.bundles.length).toBeGreaterThan(0);
    expect(b.services.find((s) => s.service === 'broadcasts')).toMatchObject({ state: 'available', source: null, trialUsed: false });
  });

  it('a staff price change applies to new quotes and is kept in the price history', async () => {
    const cat = (await call(admin, 'GET', '/admin/billing/catalog')).json<BillingCatalog>();
    const next = { ...cat, services: { ...cat.services, crm: { ...cat.services.crm, monthlyPrice: 44_000, quarterlyDiscount: 10 } } };
    expect((await call(admin, 'PUT', '/admin/billing/catalog', next)).statusCode).toBe(200);
    const req = (await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'addon', service: 'crm', months: 3 })).json<SubscriptionRequest>();
    expect(req.suggestedAmount).toBe(118_800); // 44,000 × 3 − 10%
    await call(merchant, 'DELETE', `/merchant/businesses/${biz.id}/billing/requests/${req.id}`);

    const history = (await call(admin, 'GET', '/admin/audit?action=settings.changed')).json<AuditRow[] | { items: AuditRow[] }>();
    const rows = Array.isArray(history) ? history : history.items;
    const change = rows.find((r) => (r.changes as { key?: string }).key === 'billing-catalog');
    expect((change!.changes as { after: BillingCatalog }).after.services.crm.monthlyPrice).toBe(44_000);

    // Invalid catalogues are refused: duplicate bundle ids, a one-service bundle.
    const dup = { ...next, bundles: [next.bundles[0], next.bundles[0]] };
    expect((await call(admin, 'PUT', '/admin/billing/catalog', dup)).statusCode).toBe(400);
    const thin = { ...next, bundles: [{ ...next.bundles[0]!, services: ['pos'] }] };
    expect((await call(admin, 'PUT', '/admin/billing/catalog', thin)).statusCode).toBe(400);
  });

  it('a product taken off sale cannot be requested', async () => {
    const cat = (await call(admin, 'GET', '/admin/billing/catalog')).json<BillingCatalog>();
    await call(admin, 'PUT', '/admin/billing/catalog', { ...cat, services: { ...cat.services, ticketing: { ...cat.services.ticketing, active: false } } });
    const res = await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'addon', service: 'ticketing', months: 1 });
    expect(res.statusCode).toBe(400);
  });

  it('a free trial unlocks the service once, and never records revenue', async () => {
    expect((await broadcast()).json().error.code).toBe('PLAN_FEATURE');
    expect((await call(citizen, 'POST', `/merchant/businesses/${biz.id}/billing/trials`, { service: 'broadcasts' })).statusCode).toBe(403);
    const before = await payments();
    const res = await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/trials`, { service: 'broadcasts' });
    expect(res.statusCode).toBe(201);
    expect(res.json<MerchantServiceStatus>()).toMatchObject({ state: 'trial', source: 'trial', trialUsed: true });
    expect((await broadcast()).statusCode).toBe(201);
    expect(await payments()).toBe(before);

    // Once per service, ever — even after it ends.
    await h.db.execute(sql`update service_trials set ends_at = now() - interval '1 minute' where business_id = ${biz.id} and service = 'broadcasts'`);
    expect(await status('broadcasts')).toMatchObject({ state: 'expired', source: null, trialUsed: true });
    expect((await broadcast()).json().error.code).toBe('PLAN_FEATURE');
    const again = await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/trials`, { service: 'broadcasts' });
    expect(again.json().error.code).toBe('TRIAL_USED');
    // `featured` (advertising) has no trial.
    expect((await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/trials`, { service: 'featured' })).statusCode).toBe(400);
  });

  it('payments are idempotent: a retried activation records once and a reused key is refused', async () => {
    const pay = { service: 'smart_insights', months: 1, amount: 40_000, method: 'cash', idempotencyKey: 'test-key-0001' };
    const before = await payments();
    const first = await call(admin, 'POST', `/admin/businesses/${biz.id}/addons`, pay);
    const second = await call(admin, 'POST', `/admin/businesses/${biz.id}/addons`, pay);
    expect(first.statusCode).toBe(201);
    expect(second.json<{ id: string; replayed?: boolean }>()).toMatchObject({ id: first.json<{ id: string }>().id, replayed: true });
    expect(await payments()).toBe(before + 1);
    const ledger = await h.db.execute<{ n: number }>(sql`select count(*)::int as n from ledger_entries where source_id = ${first.json<{ id: string }>().id}`);
    expect(ledger.rows[0]!.n).toBe(1);
    // Both calls extended the add-on once: one month from now.
    const until = new Date((await status('smart_insights')).expiresAt!).getTime();
    expect(Math.abs(until - (Date.now() + 30 * 86_400_000))).toBeLessThan(60_000);

    const reused = await call(admin, 'POST', `/admin/businesses/${biz.id}/addons`, { ...pay, service: 'crm' });
    expect(reused.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('a bundle bought through a request unlocks all its services, as copied at purchase', async () => {
    const cat = (await call(admin, 'GET', '/admin/billing/catalog')).json<BillingCatalog>();
    const growth = cat.bundles.find((b) => b.id === 'growth-pack')!;
    const req = (await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'bundle', bundleId: 'growth-pack', months: 12 })).json<SubscriptionRequest>();
    expect(req).toMatchObject({ kind: 'bundle', bundleId: 'growth-pack', suggestedAmount: priceFor(growth, 12) });
    expect((await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'bundle', bundleId: 'growth-pack', months: 1 })).statusCode).toBe(409);
    const ok = await call(admin, 'POST', `/admin/subscription-requests/${req.id}/approve`, { amount: req.suggestedAmount, method: 'transfer', reference: 'BNK-7' });
    expect(ok.json<SubscriptionRequest>().status).toBe('approved');
    // Approving twice never activates twice.
    expect((await call(admin, 'POST', `/admin/subscription-requests/${req.id}/approve`, { amount: 1, method: 'cash' })).statusCode).toBe(409);

    const b = await billing();
    expect(b.bundles).toEqual([expect.objectContaining({ bundleId: 'growth-pack', active: true, services: growth.services })]);
    for (const s of growth.services) expect(b.services.find((x) => x.service === s)).toMatchObject({ state: 'bundle', bundleId: 'growth-pack' });
    // Past the gate: only the once-a-day cooldown (the trial already sent one today) stands.
    expect((await broadcast()).json().error.code).toBe('BROADCAST_COOLDOWN');
    // Asking for a service the bundle already gives is refused.
    expect((await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'addon', service: 'coupons', months: 1 })).statusCode).toBe(400);

    // Editing the bundle later does not change what was sold.
    await call(admin, 'PUT', '/admin/billing/catalog', { ...cat, bundles: cat.bundles.map((x) => (x.id === 'growth-pack' ? { ...x, services: ['coupons', 'crm'] } : x)) });
    expect(await status('broadcasts')).toMatchObject({ state: 'bundle' });
  });

  it('Dari can suspend a service the merchant pays for, and grant one for a limited time', async () => {
    const off = await call(admin, 'PUT', `/admin/businesses/${biz.id}/services/broadcasts`, { enabled: false, note: 'شكاوى رسائل مزعجة' });
    expect(off.json<MerchantServiceStatus>()).toMatchObject({ state: 'suspended', source: null });
    expect((await broadcast()).json().error.code).toBe('PLAN_FEATURE');
    await call(admin, 'PUT', `/admin/businesses/${biz.id}/services/broadcasts`, { enabled: null });
    expect(await status('broadcasts')).toMatchObject({ state: 'bundle' });

    const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const grant = await call(admin, 'PUT', `/admin/businesses/${biz.id}/services/pos`, { enabled: true, note: 'تجربة ممنوحة', until });
    expect(grant.json<MerchantServiceStatus>()).toMatchObject({ state: 'granted', source: 'admin' });
    // The grant lapses by itself.
    await h.db.execute(sql`update business_service_switches set expires_at = now() - interval '1 minute' where business_id = ${biz.id} and service = 'pos'`);
    expect(await status('pos')).toMatchObject({ state: 'available', source: null, adminSwitch: null });
  });

  it('shows a pending request as pending payment, and recommends with a reason', async () => {
    await call(merchant, 'POST', `/merchant/businesses/${biz.id}/billing/requests`, { kind: 'addon', service: 'inventory', months: 1 });
    expect(await status('inventory')).toMatchObject({ state: 'pending_payment' });
    const recs = (await billing()).recommendations;
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) expect(r.reason.length).toBeGreaterThan(10);
    expect(recs.every((r) => r.id !== 'broadcasts')).toBe(true);
  });

  it('computes MRR and churn from recorded payments only', async () => {
    expect((await call(citizen, 'GET', '/admin/billing/analytics')).statusCode).toBe(403);
    const a = (await call(admin, 'GET', '/admin/billing/analytics')).json<BillingAnalytics>();
    const live = await h.db.execute<{ mrr: number }>(
      sql`select coalesce(sum(amount::numeric / months), 0)::float8 as mrr from plan_payments where amount > 0 and period_start <= now() and period_end > now() and plan is null`,
    );
    expect(a.mrr).toBe(Math.round(live.rows[0]!.mrr));
    expect(a.arr).toBe(a.mrr * 12);
    expect(a.activeTrials).toBe(0);
    expect(a.pendingRequests).toBeGreaterThanOrEqual(1);
    expect(a.byMonth).toHaveLength(12);
    expect(a.byProduct.find((p) => p.product === 'bundle:growth-pack')).toMatchObject({ activePaid: 1 });

    // A paid add-on that ended 10 days ago is churn.
    await h.db.execute(sql`update plan_payments set period_start = now() - interval '40 days', period_end = now() - interval '10 days' where idempotency_key = 'test-key-0001'`);
    const after = (await call(admin, 'GET', '/admin/billing/analytics')).json<BillingAnalytics>();
    expect(after.churned30d).toBeGreaterThanOrEqual(1);
    expect(after.mrr).toBeLessThan(a.mrr);
  });

  it('records every bundle payment as platform income once', async () => {
    const rows = await h.db.execute<{ n: number; amount: number }>(sql`
      select count(*)::int as n, coalesce(sum(l.amount), 0)::int as amount
      from ledger_entries l join plan_payments p on p.id::text = l.source_id::text
      where p.bundle_id = 'growth-pack'`);
    const paid = await h.db.execute<{ amount: number }>(sql`select amount from plan_payments where bundle_id = 'growth-pack'`);
    expect(rows.rows[0]).toEqual({ n: 1, amount: paid.rows[0]!.amount });
  });
});
