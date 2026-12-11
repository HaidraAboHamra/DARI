import type { BalanceSheet, ErpAccount, ErpOverview, Party, PartyStatement, ProfitAndLoss, TrialBalanceRow, Voucher } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName, grantService, localDatePlus } from './helpers/lookup';

/** Merchant ERP core: debts in lira and dollars, vouchers, double entry, statements, period lock. */
describe('merchant ERP core (e2e)', () => {
  let h: Harness;
  let admin: string;
  let merchant: string;
  let base: string;
  let customer: Party;
  let supplier: Party;
  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, token: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const post = (url: string, payload: object) => call('POST', `${base}${url}`, merchant, payload);
  const get = <T>(url: string) => call('GET', `${base}${url}`, merchant).then((r) => r.json<T>());

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
    merchant = await loginAs(h.app, 'merchant');
    const shop = await businessByName(h.app, 'مطعم الشام');
    base = `/merchant/businesses/${shop.id}/erp`;
  });
  afterAll(() => h.close());

  it('is a paid service, and only for the business team', async () => {
    const locked = await call('GET', base, merchant);
    expect(locked.statusCode).toBe(409);
    expect(locked.json().error.code).toBe('PLAN_FEATURE');
    const shop = base.split('/')[3]!;
    await grantService(h.app, admin, shop, 'ledger');
    expect((await call('GET', base, merchant)).statusCode).toBe(200);
    expect((await call('GET', base, await loginAs(h.app, 'citizen'))).statusCode).toBe(403);
    // Ledger alone does not open the accountant's tools.
    expect((await call('GET', `${base}/journal`, merchant)).json().error.code).toBe('PLAN_FEATURE');
  });

  it('keeps debts per customer in lira and dollars, within the credit limit', async () => {
    customer = (await post('/parties', { kind: 'customer', name: 'أبو علي', phone: '0933000111', creditLimit: 1_000_000 })).json();
    supplier = (await post('/parties', { kind: 'supplier', name: 'مستودع الخير' })).json();

    const noRate = await post('/vouchers', { kind: 'customer_charge', partyId: customer.id, currency: 'USD', amount: 20 });
    expect(noRate.json().error.code).toBe('RATE_MISSING');
    expect((await post('/rates', { currency: 'USD', rate: 13000 })).statusCode).toBe(201);

    expect((await post('/vouchers', { kind: 'customer_charge', partyId: customer.id, amount: 300_000 })).statusCode).toBe(201);
    const usd = (await post('/vouchers', { kind: 'customer_charge', partyId: customer.id, currency: 'USD', amount: 20 })).json<Voucher>();
    expect(usd.baseAmount).toBe(260_000);
    expect(usd.amount).toBe(2000);

    const over = await post('/vouchers', { kind: 'customer_charge', partyId: customer.id, amount: 500_000 });
    expect(over.json().error.code).toBe('CREDIT_LIMIT');

    const receipt = (await post('/vouchers', { kind: 'receipt', partyId: customer.id, amount: 100_000 })).json<Voucher>();
    let p = await get<Party>(`/parties/${customer.id}`);
    expect(p.balance).toBe(460_000);
    expect(p.balances).toEqual(expect.arrayContaining([{ currency: 'SYP', amount: 200_000 }, { currency: 'USD', amount: 2000 }]));

    // Voiding posts a reversal; the debt comes back. A voucher is voided once.
    expect((await post(`/vouchers/${receipt.id}/void`, {})).statusCode).toBe(201);
    expect((await post(`/vouchers/${receipt.id}/void`, {})).json().error.code).toBe('ALREADY_VOID');
    p = await get<Party>(`/parties/${customer.id}`);
    expect(p.balance).toBe(560_000);

    const statement = await get<PartyStatement>(`/parties/${customer.id}/statement`);
    expect(statement.lines).toHaveLength(4);
    expect(statement.closing).toBe(560_000);

    const debts = await get<Party[]>('/parties?withDebt=true');
    expect(debts.map((d) => d.name)).toContain('أبو علي');
  });

  it('records supplier debts, payments and expenses', async () => {
    await post('/vouchers', { kind: 'supplier_charge', partyId: supplier.id, currency: 'USD', amount: 50 });
    await post('/vouchers', { kind: 'payment', partyId: supplier.id, currency: 'USD', amount: 30 });
    const accounts = await get<ErpAccount[]>('/accounts');
    const power = accounts.find((a) => a.name === 'كهرباء ومولدة')!;
    await post('/vouchers', { kind: 'expense', accountId: power.id, amount: 25_000 });
    // USD paid from the SYP till is refused.
    const syp = accounts.find((a) => a.systemKey === 'cash_syp')!;
    expect((await post('/vouchers', { kind: 'payment', partyId: supplier.id, currency: 'USD', amount: 1, cashAccountId: syp.id })).statusCode).toBe(400);

    const s = await get<Party>(`/parties/${supplier.id}`);
    expect(s.balance).toBe(-260_000);
    const overview = await get<ErpOverview>('');
    expect(overview.receivable).toBe(560_000);
    expect(overview.payable).toBe(260_000);
    expect(overview.cash).toEqual(expect.arrayContaining([{ currency: 'USD', amount: -3000 }, { currency: 'SYP', amount: -25_000 }]));
  });

  it('produces balanced statements once accounting is on', async () => {
    await grantService(h.app, admin, base.split('/')[3]!, 'accounting');
    const accounts = await get<ErpAccount[]>('/accounts');
    const cash = accounts.find((a) => a.systemKey === 'cash_syp')!;
    const equity = accounts.find((a) => a.systemKey === 'equity')!;
    const today = localDatePlus(0);
    const unbalanced = await post('/journal', { date: today, memo: 'رأس المال', lines: [{ accountId: cash.id, debit: 100 }, { accountId: equity.id, credit: 90 }] });
    expect(unbalanced.statusCode).toBe(400);
    expect((await post('/journal', { date: today, memo: 'رأس المال', opening: true, lines: [{ accountId: cash.id, debit: 1_000_000 }, { accountId: equity.id, credit: 1_000_000 }] })).statusCode).toBe(201);

    const tb = await get<TrialBalanceRow[]>('/reports/trial-balance');
    expect(tb.reduce((s, r) => s + r.debit, 0)).toBe(tb.reduce((s, r) => s + r.credit, 0));

    const pl = await get<ProfitAndLoss>('/reports/profit-and-loss');
    expect(pl.totalIncome).toBe(560_000);
    expect(pl.totalExpenses).toBe(650_000 + 25_000);

    const bs = await get<BalanceSheet>('/reports/balance-sheet');
    expect(bs.totalAssets).toBe(bs.totalLiabilitiesAndEquity);
  });

  it('locks a period: nothing posts on or before it, and the lock never moves back', async () => {
    const yesterday = localDatePlus(-1);
    expect((await post('/lock', { through: yesterday })).statusCode).toBe(201);
    const late = await post('/vouchers', { kind: 'receipt', partyId: customer.id, amount: 1000, date: yesterday });
    expect(late.json().error.code).toBe('PERIOD_LOCKED');
    expect((await post('/lock', { through: localDatePlus(-5) })).json().error.code).toBe('LOCK_BACKWARDS');
    expect((await post('/vouchers', { kind: 'receipt', partyId: customer.id, amount: 1000 })).statusCode).toBe(201);
  });
});
