import { monthOf, type PeriodSummary, type TeamDepartment, type TeamTask } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyTeamDemo } from '../src/infrastructure/database/seed/seed-team-apply';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

describe('team demo data (e2e)', () => {
  let h: Harness;
  let admin: string;
  const month = monthOf(new Date());

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
  });
  afterAll(() => h.close());

  it('seeds four 25 % departments with a month to look at, once', async () => {
    expect(await applyTeamDemo(h.db)).toBe(true);
    expect(await applyTeamDemo(h.db)).toBe(false);
    const p = (await h.app.inject({ method: 'GET', url: `/api/v1/admin/team/periods/${month}`, headers: auth(admin) })).json<PeriodSummary>();
    expect(p).toMatchObject({ income: 1_420_000, expenses: 270_000, profit: 1_150_000, pendingTasks: 2 });
    expect(p.departments.map((d) => d.shareBps)).toEqual([2500, 2500, 2500, 2500]);
    expect(p.departments.every((d) => d.allocated === d.pool && d.pool > 0)).toBe(true);
    // Demo members can log in and see their page.
    const rami = await login(h.app, '0900000020');
    expect((await h.app.inject({ method: 'GET', url: '/api/v1/team/me', headers: auth(rami) })).json().memberships[0]).toMatchObject({ departmentName: 'التقنية', isHead: true });
  });

  it('wipes the demo rows but keeps the departments', async () => {
    const res = await h.app.inject({ method: 'POST', url: '/api/v1/admin/team/demo/clear', headers: auth(admin) });
    expect(res.json()).toEqual({ tasks: 10, entries: 6, members: 7 });
    const deps = (await h.app.inject({ method: 'GET', url: '/api/v1/team/departments', headers: auth(admin) })).json<TeamDepartment[]>();
    expect(deps.map((d) => [d.name, d.members.length])).toEqual([
      ['التقنية', 0],
      ['التسويق والمبيعات', 0],
      ['العمليات والتوصيل', 0],
      ['خدمة العملاء والمحتوى', 0],
    ]);
    expect((await h.app.inject({ method: 'GET', url: `/api/v1/team/tasks?month=${month}`, headers: auth(admin) })).json<TeamTask[]>()).toEqual([]);
    expect((await h.app.inject({ method: 'GET', url: `/api/v1/admin/team/periods/${month}`, headers: auth(admin) })).json<PeriodSummary>()).toMatchObject({ income: 0, expenses: 0 });
  });
});
