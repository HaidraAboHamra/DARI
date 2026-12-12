import type { AdminWalletSummary, CashInPoint, Page, TopupRequest, WalletEntry, WalletMoveResult, WalletOverview, WalletSettings } from '@dari/contracts';
import { DEFAULT_WALLET_SETTINGS } from '@dari/contracts';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';

/** Dari Pay (docs/SUPER_APP.md §1): double-entry wallet, top-ups, transfers, cash-in points. */
describe('wallet (e2e)', () => {
  let h: Harness;
  let admin: string;
  let citizen: string;
  let merchant: string;
  let courier: string;
  const call = (token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const wallet = async (token: string) => (await call(token, 'GET', '/wallet')).json<WalletOverview>();

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
    citizen = await loginAs(h.app, 'citizen');
    merchant = await loginAs(h.app, 'merchant');
    courier = await loginAs(h.app, 'courier');
    const settings: WalletSettings = {
      ...DEFAULT_WALLET_SETTINGS,
      channels: { ...DEFAULT_WALLET_SETTINGS.channels, syriatel_cash: { enabled: true, account: '0933000111', holder: 'داري' } },
    };
    expect((await call(admin, 'PUT', '/admin/wallet/settings', settings)).statusCode).toBe(200);
  });
  afterAll(() => h.close());

  it('starts empty and lists only the enabled top-up channels', async () => {
    const w = await wallet(citizen);
    expect(w.balance).toBe(0);
    expect(w.channels).toEqual([{ channel: 'syriatel_cash', account: '0933000111', holder: 'داري' }]);
    expect(w.cashIn).toBeNull();
  });

  it('tops up by transfer once finance checks the operation number', async () => {
    const off = await call(citizen, 'POST', '/wallet/topups', { channel: 'mtn_cash', amount: 50_000, reference: 'MTN123456' });
    expect(off.statusCode).toBe(400);

    const req = await call(citizen, 'POST', '/wallet/topups', { channel: 'syriatel_cash', amount: 100_000, reference: 'SY987654' });
    expect(req.statusCode).toBe(201);
    const topup = req.json<TopupRequest>();
    expect(topup.status).toBe('pending');

    const again = await call(merchant, 'POST', '/wallet/topups', { channel: 'syriatel_cash', amount: 100_000, reference: 'sy987654' });
    expect(again.json<{ error: { code: string } }>().error.code).toBe('TOPUP_DUPLICATE');

    expect((await call(citizen, 'POST', `/admin/wallet/topups/${topup.id}/approve`)).statusCode).toBe(403);
    const queue = (await call(admin, 'GET', '/admin/wallet/topups?status=pending')).json<TopupRequest[]>();
    expect(queue.find((t) => t.id === topup.id)?.user?.phone).toBe('+963900000005');

    const ok = await call(admin, 'POST', `/admin/wallet/topups/${topup.id}/approve`);
    expect(ok.json<TopupRequest>().status).toBe('approved');
    expect((await call(admin, 'POST', `/admin/wallet/topups/${topup.id}/approve`)).statusCode).toBe(409);
    expect((await wallet(citizen)).balance).toBe(100_000);
  });

  it('transfers between people exactly once per attempt and never below zero', async () => {
    const key = uuid();
    const body = { phone: '0900000002', amount: 30_000, note: 'حصتي', key };
    const first = await call(citizen, 'POST', '/wallet/transfer', body);
    expect(first.statusCode).toBe(200);
    const moved = first.json<WalletMoveResult>();
    expect(moved.balance).toBe(70_000);
    // A retry of the same attempt (lost response) moves nothing.
    const retry = (await call(citizen, 'POST', '/wallet/transfer', body)).json<WalletMoveResult>();
    expect(retry.txId).toBe(moved.txId);
    expect((await wallet(citizen)).balance).toBe(70_000);
    expect((await wallet(merchant)).balance).toBe(30_000);

    const broke = await call(citizen, 'POST', '/wallet/transfer', { phone: '0900000002', amount: 70_001, key: uuid() });
    expect(broke.json<{ error: { code: string } }>().error.code).toBe('INSUFFICIENT_BALANCE');
    expect((await call(citizen, 'POST', '/wallet/transfer', { phone: '0900000005', amount: 1, key: uuid() })).statusCode).toBe(400);

    const history = (await call(merchant, 'GET', '/wallet/entries')).json<Page<WalletEntry>>();
    expect(history.items[0]).toMatchObject({ kind: 'transfer', amount: 30_000, balanceAfter: 30_000 });
    expect(history.items[0]!.memo).toContain('حصتي');
  });

  it('lets an appointed driver take cash and credit the customer, up to the cash limit', async () => {
    const denied = await call(courier, 'POST', '/wallet/cash-in', { phone: '0900000005', amount: 10_000, key: uuid() });
    expect(denied.statusCode).toBe(403);

    const point = await call(admin, 'POST', '/admin/wallet/points', { phone: '0900000003', kind: 'driver', label: 'السائق سامر', creditLimit: 100_000 });
    expect(point.json<CashInPoint>()).toMatchObject({ kind: 'driver', creditLimit: 100_000, balance: 0 });
    expect((await wallet(courier)).cashIn).toEqual({ kind: 'driver', label: 'السائق سامر' });

    const cash = (await call(courier, 'POST', '/wallet/cash-in', { phone: '0900000005', amount: 80_000, key: uuid() })).json<WalletMoveResult>();
    expect(cash.balance).toBe(-80_000);
    expect((await wallet(citizen)).balance).toBe(150_000);
    // The driver holds 80 000 of Dari's cash; another 30 000 would pass the 100 000 limit.
    const over = await call(courier, 'POST', '/wallet/cash-in', { phone: '0900000005', amount: 30_000, key: uuid() });
    expect(over.json<{ error: { code: string } }>().error.code).toBe('INSUFFICIENT_BALANCE');

    // Settles the cash at the office: finance credits the driver's wallet back to zero.
    const settled = (await call(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000003', amount: 80_000, reason: 'تسليم نقد للمكتب' })).json<WalletMoveResult>();
    expect(settled.balance).toBe(0);
    const points = (await call(admin, 'GET', '/admin/wallet/points')).json<CashInPoint[]>();
    expect(points.find((p) => p.phone === '+963900000003')?.today).toBe(80_000);
  });

  it('serialises concurrent spending: parallel transfers never overdraw', async () => {
    // 150 000 available; five 70 000 transfers at once → exactly two go through.
    const results = await Promise.all(Array.from({ length: 5 }, () => call(citizen, 'POST', '/wallet/transfer', { phone: '0900000004', amount: 70_000, key: uuid() })));
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(2);
    expect((await wallet(citizen)).balance).toBe(10_000);
    const editor = await loginAs(h.app, 'editor');
    expect((await wallet(editor)).balance).toBe(140_000);
  });

  it('keeps the books balanced: what customers hold is what came in', async () => {
    const s = (await call(admin, 'GET', '/admin/wallet/summary')).json<AdminWalletSummary>();
    expect(s.cashIn).toBe(100_000);
    // 10 000 citizen + 140 000 editor + 30 000 merchant + 0 driver = 100 000 transferred in + 80 000 cash settled at the office.
    expect(s.customerBalances).toBe(180_000);
    expect(s.pendingTopups).toBe(0);
  });
});
