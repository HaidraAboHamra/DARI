import { addMonths, type FinanceOverview, type LedgerEntry, type MemberBalance, monthOf, type PeriodSummary, type TeamDepartment, type TeamMe, type TeamTask } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { businessByName } from './helpers/lookup';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

const HEAD = '0900000020';
const DEV = '0900000021';
const SELLER = '0900000022';

describe('team profit sharing (e2e)', () => {
  let h: Harness;
  let admin: string;
  let head: string;
  let dev: string;
  let seller: string;
  let citizen: string;
  let deps: TeamDepartment[];
  const thisMonth = monthOf(new Date());
  const lastMonth = addMonths(thisMonth, -1);
  const inject = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, token: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const dep = (name: string) => deps.find((d) => d.name === name)!;
  const memberId = (depName: string, phoneTail: string) => dep(depName).members.find((m) => m.user.phone.endsWith(phoneTail))!.user.id;

  beforeAll(async () => {
    h = await createHarness();
    [admin, citizen] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'citizen')]);
  });
  afterAll(() => h.close());

  it('sets up departments with shares that must total 100 %', async () => {
    for (const name of ['التقنية', 'التسويق والمبيعات', 'العمليات', 'خدمة العملاء']) {
      expect((await inject('POST', '/admin/team/departments', admin, { name })).statusCode).toBe(201);
    }
    expect((await inject('POST', '/admin/team/departments', admin, { name: 'التقنية' })).statusCode).toBe(409);
    expect((await inject('POST', '/admin/team/departments', citizen, { name: 'قسم' })).statusCode).toBe(403);
    deps = (await inject('GET', '/team/departments', admin)).json();
    const shares = (bps: number[]) => ({ shares: deps.map((d, i) => ({ departmentId: d.id, shareBps: bps[i] })) });
    expect((await inject('PUT', '/admin/team/shares', admin, shares([2500, 2500, 2500, 2000]))).statusCode).toBe(400);
    expect((await inject('PUT', '/admin/team/shares', admin, shares([2500, 2500, 2500, 2500]))).statusCode).toBe(204);
  });

  it('adds members by phone, creating accounts for new people', async () => {
    const add = (phone: string, name: string, depName: string, isHead = false) => inject('POST', '/admin/team/members', admin, { phone, name, departmentId: dep(depName).id, isHead });
    expect((await add(HEAD, 'رامي رئيس التقنية', 'التقنية', true)).statusCode).toBe(201);
    expect((await add(DEV, 'لينا المبرمجة', 'التقنية')).statusCode).toBe(201);
    expect((await add(SELLER, 'سامي المبيعات', 'التسويق والمبيعات')).statusCode).toBe(201);
    deps = (await inject('GET', '/team/departments', admin)).json();
    expect(dep('التقنية').members.map((m) => [m.user.name, m.isHead])).toEqual([
      ['رامي رئيس التقنية', true],
      ['لينا المبرمجة', false],
    ]);
    [head, dev, seller] = await Promise.all([login(h.app, HEAD), login(h.app, DEV), login(h.app, SELLER)]);
    // Outsiders have no team page; members see only their own department.
    expect((await inject('GET', '/team/me', citizen)).statusCode).toBe(403);
    expect((await inject('GET', '/team/departments', dev)).json<TeamDepartment[]>().map((d) => d.name)).toEqual(['التقنية']);
  });

  it('members propose, heads approve — never their own', async () => {
    const tech = dep('التقنية').id;
    const today = `${thisMonth}-01`;
    const proposed = (await inject('POST', '/team/tasks', dev, { departmentId: tech, title: 'شاشة الدفع في التطبيق', points: 5, doneOn: today })).json<{ id: string; status: string }>();
    expect(proposed.status).toBe('proposed');
    // A member cannot log work for others, nor review.
    expect((await inject('POST', '/team/tasks', dev, { departmentId: tech, assigneeId: memberId('التقنية', '20'), title: 'مهمة', points: 1, doneOn: today })).statusCode).toBe(403);
    expect((await inject('POST', `/team/tasks/${proposed.id}/review`, dev, { decision: 'approved' })).statusCode).toBe(403);
    expect((await inject('POST', `/team/tasks/${proposed.id}/review`, head, { decision: 'approved' })).statusCode).toBe(204);

    // The head's task for a member is approved at once; their own needs the admin.
    const forDev = (await inject('POST', '/team/tasks', head, { departmentId: tech, assigneeId: memberId('التقنية', '21'), title: 'إصلاح خطأ الخريطة', points: 1, doneOn: today })).json();
    expect(forDev.status).toBe('approved');
    const own = (await inject('POST', '/team/tasks', head, { departmentId: tech, title: 'تصميم قاعدة البيانات', points: 3, doneOn: today })).json();
    expect(own.status).toBe('proposed');
    expect((await inject('POST', `/team/tasks/${own.id}/review`, head, { decision: 'approved' })).statusCode).toBe(403);
    expect((await inject('POST', `/team/tasks/${own.id}/review`, admin, { decision: 'approved' })).statusCode).toBe(204);
    // Wrong department, future date.
    expect((await inject('POST', '/team/tasks', seller, { departmentId: tech, title: 'مهمة', points: 1, doneOn: today })).statusCode).toBe(403);
    expect((await inject('POST', '/team/tasks', dev, { departmentId: tech, title: 'مهمة', points: 1, doneOn: `${addMonths(thisMonth, 1)}-01` })).statusCode).toBe(400);

    // Scope: the member sees their own tasks, the head the department.
    expect((await inject('GET', `/team/tasks?month=${thisMonth}`, dev)).json<TeamTask[]>()).toHaveLength(2);
    expect((await inject('GET', `/team/tasks?month=${thisMonth}`, head)).json<TeamTask[]>()).toHaveLength(3);
  });

  it('counts subscription payments as income automatically and previews the split', async () => {
    const biz = await businessByName(h.app, 'مطعم الشام');
    expect((await inject('POST', `/admin/businesses/${biz.id}/payments`, admin, { plan: 'pro', months: 1, amount: 900_000, method: 'cash' })).statusCode).toBe(201);
    expect((await inject('POST', '/admin/team/ledger', admin, { kind: 'expense', category: 'servers', amount: 100_000, occurredOn: `${thisMonth}-01`, method: 'transfer', counterparty: 'Hetzner' })).statusCode).toBe(201);
    expect((await inject('POST', '/admin/team/ledger', admin, { kind: 'expense', category: 'subscriptions', amount: 1, occurredOn: `${thisMonth}-01`, method: 'cash' })).statusCode).toBe(400);

    const entries = (await inject('GET', `/admin/team/ledger?month=${thisMonth}`, admin)).json<LedgerEntry[]>();
    const auto = entries.find((e) => e.source === 'subscription')!;
    expect(auto).toMatchObject({ kind: 'income', category: 'subscriptions', amount: 900_000, counterparty: 'مطعم الشام' });
    expect((await inject('DELETE', `/admin/team/ledger/${auto.id}`, admin)).statusCode).toBe(409);

    const p = (await inject('GET', `/admin/team/periods/${thisMonth}`, admin)).json<PeriodSummary>();
    expect(p).toMatchObject({ status: 'open', income: 900_000, expenses: 100_000, profit: 800_000, distributable: 800_000, closable: false });
    const tech = p.departments.find((d) => d.name === 'التقنية')!;
    expect(tech.pool).toBe(200_000);
    expect(tech.points).toBe(9);
    // Dev: 5 + 1 of 9 points; head: 3 of 9.
    expect(tech.members.map((m) => [m.user.name, m.amount])).toEqual([
      ['لينا المبرمجة', 133_333],
      ['رامي رئيس التقنية', 66_667],
    ]);
    // Nobody in growth did approved work yet: its pool would carry over.
    expect(p.departments.find((d) => d.name === 'التسويق والمبيعات')).toMatchObject({ allocated: 0, carryOut: 200_000 });

    const me = (await inject('GET', '/team/me', dev)).json<TeamMe>();
    expect(me.current[0]).toMatchObject({ points: 6, departmentPoints: 9, expected: 133_333 });
  });

  it('closes past months in order, freezes them and pays members what is due', async () => {
    const tech = dep('التقنية').id;
    const growth = dep('التسويق والمبيعات').id;
    const day = `${lastMonth}-15`;
    expect((await inject('POST', '/admin/team/ledger', admin, { kind: 'income', category: 'ads', amount: 400_000, occurredOn: day, method: 'cash', counterparty: 'مطعم الشام' })).statusCode).toBe(201);
    const task = (await inject('POST', '/team/tasks', seller, { departmentId: growth, title: 'حملة إعلانية', points: 2, doneOn: day })).json();
    await inject('POST', '/team/tasks', head, { departmentId: tech, assigneeId: memberId('التقنية', '21'), title: 'رفع السيرفر', points: 4, doneOn: day });

    // Current month: not yet. Last month: blocked by the pending proposal.
    expect((await inject('POST', `/admin/team/periods/${thisMonth}/close`, admin)).statusCode).toBe(409);
    const blocked = await inject('POST', `/admin/team/periods/${lastMonth}/close`, admin);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.message).toContain('بانتظار الاعتماد');
    await inject('POST', `/team/tasks/${task.id}/review`, admin, { decision: 'approved' });

    const closed = (await inject('POST', `/admin/team/periods/${lastMonth}/close`, admin)).json<PeriodSummary>();
    expect(closed).toMatchObject({ status: 'closed', income: 400_000, profit: 400_000 });
    expect(closed.departments.map((d) => [d.name, d.allocated, d.carryOut])).toEqual([
      ['التقنية', 100_000, 0],
      ['التسويق والمبيعات', 100_000, 0],
      ['العمليات', 0, 100_000],
      ['خدمة العملاء', 0, 100_000],
    ]);
    expect((await inject('POST', `/admin/team/periods/${lastMonth}/close`, admin)).statusCode).toBe(409);

    // Frozen: no new entries or tasks in a closed month.
    const late = await inject('POST', '/admin/team/ledger', admin, { kind: 'expense', category: 'rent', amount: 5000, occurredOn: day, method: 'cash' });
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe('PERIOD_CLOSED');
    expect((await inject('POST', '/team/tasks', dev, { departmentId: tech, title: 'متأخرة', points: 1, doneOn: day })).statusCode).toBe(409);
    expect((await inject('DELETE', `/team/tasks/${task.id}`, admin)).statusCode).toBe(409);

    // This month inherits the unused pools of operations and customer care.
    const now = (await inject('GET', `/admin/team/periods/${thisMonth}`, admin)).json<PeriodSummary>();
    expect(now.departments.find((d) => d.name === 'العمليات')).toMatchObject({ carryIn: 100_000, pool: 300_000 });

    // Payouts: only from closed months, never more than due.
    const sellerId = memberId('التسويق والمبيعات', '22');
    expect((await inject('POST', '/admin/team/payouts', admin, { userId: sellerId, amount: 100_001, method: 'cash', paidOn: `${thisMonth}-01` })).statusCode).toBe(409);
    expect((await inject('POST', '/admin/team/payouts', admin, { userId: sellerId, amount: 60_000, method: 'mobile_wallet', paidOn: `${thisMonth}-01`, reference: 'SC-1' })).json()).toMatchObject({ due: 40_000 });
    const balances = (await inject('GET', '/admin/team/balances', admin)).json<MemberBalance[]>();
    expect(balances.find((b) => b.user.id === sellerId)).toMatchObject({ earned: 100_000, paid: 60_000, due: 40_000, departments: ['التسويق والمبيعات'] });

    const me = (await inject('GET', '/team/me', seller)).json<TeamMe>();
    expect(me.balance).toEqual({ earned: 100_000, paid: 60_000, due: 40_000 });
    expect(me.history).toEqual([expect.objectContaining({ month: lastMonth, points: 2, amount: 100_000 })]);
    expect(me.payouts[0]).toMatchObject({ amount: 60_000, method: 'mobile_wallet' });

    const overview = (await inject('GET', '/admin/team/overview', admin)).json<FinanceOverview>();
    expect(overview).toMatchObject({ totalIncome: 1_300_000, totalExpenses: 100_000, totalPayouts: 60_000, cashOnHand: 1_140_000, totalDue: 140_000, lastClosedMonth: lastMonth });
    expect(overview.months.slice(0, 2).map((m) => [m.month, m.status])).toEqual([
      [thisMonth, 'open'],
      [lastMonth, 'closed'],
    ]);
  });
});
