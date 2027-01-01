import {
  addMonths,
  type FinanceOverview,
  LEDGER_CATEGORY_LABEL,
  type LedgerEntry,
  localDate,
  type MemberBalance,
  monthLabelAr,
  monthOf,
  PAYMENT_METHOD_LABEL,
  type Payout,
  type PeriodSummary,
  TASK_STATUS_LABEL,
  TEAM_TIME_ZONE,
  type TeamDepartment,
  type TeamTask,
} from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { clearTeamDemo, closeMonth, deleteLedgerEntry, deleteTask, setDepartmentActive, updateMember } from '@/actions/team';
import { ActionButton, DepartmentForm, LedgerForm, MemberForm, PayoutForm, ReviewButtons, SharesForm, TaskForm } from '@/components/team/team-forms';
import { Badge, EmptyState, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { lira, localPhone, money, number } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'فريق داري والأرباح' };

/** Each tab names the permission it needs; the API enforces the same split. */
const TABS = [
  { id: 'month', label: 'الشهر والأرباح', needs: 'finance.view' },
  { id: 'tasks', label: 'المهام', needs: 'team.manage' },
  { id: 'money', label: 'الدخل والمصاريف', needs: 'finance.view' },
  { id: 'payouts', label: 'الدفعات للأعضاء', needs: 'finance.view' },
  { id: 'setup', label: 'الأقسام والأعضاء', needs: 'team.manage' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const nameOf = (p: { name: string | null; phone: string }) => p.name ?? localPhone(p.phone);
const pct = (bps: number) => `${(bps / 100).toLocaleString('ar-SY')}٪`;

export default async function TeamAdminPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const { can } = await requirePermission('/admin/team', 'team.manage', 'finance.view');
  const sp = await searchParams;
  const tabs = TABS.filter((t) => can(t.needs));
  const tab: Tab = tabs.find((t) => t.id === sp.tab)?.id ?? tabs[0]!.id;
  // Without finance rights there is no ledger overview: offer the last 12 months for tasks.
  const overview: FinanceOverview | null = can('finance.view') ? await api<FinanceOverview>('/admin/team/overview') : null;
  const monthList = overview?.months ?? Array.from({ length: 12 }, (_, i) => ({ month: addMonths(monthOf(new Date()), -i), status: 'open' as const }));
  const months = monthList.map((m) => m.month);
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : months[0]!;
  const today = localDate(new Date(), TEAM_TIME_ZONE);
  const href = (t: Tab, m = month) => `/admin/team?tab=${t}&month=${m}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="فريق داري والأرباح" subtitle="المهام، الدخل والمصاريف، توزيع الأرباح على الأقسام والأعضاء، والدفعات">
        <Link href="/team" className="inline-flex min-h-10 items-center text-sm font-semibold text-gold-deep underline-offset-4 hover:underline">
          صفحة العضو ‹
        </Link>
      </PageHeader>

      <nav aria-label="أقسام اللوحة" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={href(t.id)}
            aria-current={t.id === tab ? 'page' : undefined}
            className={`flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors ${t.id === tab ? 'bg-navy text-champagne' : 'bg-white text-navy ring-1 ring-sand hover:ring-gold'}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {(tab === 'month' || tab === 'tasks' || tab === 'money') && (
        <nav aria-label="الشهر" className="-mx-4 flex gap-2 overflow-x-auto px-4">
          {monthList.map((m) => (
            <Link
              key={m.month}
              href={href(tab, m.month)}
              aria-current={m.month === month ? 'true' : undefined}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold ${m.month === month ? 'bg-gold text-navy' : 'bg-ivory text-navy ring-1 ring-sand'}`}
            >
              {monthLabelAr(m.month)}
              {m.status === 'closed' && <span aria-label="مُغلق">🔒</span>}
            </Link>
          ))}
        </nav>
      )}

      {tab === 'month' && overview && <MonthTab month={month} overview={overview} />}
      {tab === 'tasks' && <TasksTab month={month} today={today} />}
      {tab === 'money' && <MoneyTab month={month} today={today} />}
      {tab === 'payouts' && <PayoutsTab today={today} />}
      {tab === 'setup' && <SetupTab />}
    </div>
  );
}

async function MonthTab({ month, overview }: { month: string; overview: FinanceOverview }) {
  const p = await api<PeriodSummary>(`/admin/team/periods/${month}`);
  return (
    <>
      <section className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl font-bold text-navy">{monthLabelAr(month)}</h2>
        {p.status === 'closed' ? <Badge tone="navy">مُغلق — الأرقام نهائية</Badge> : <Badge tone="gold">مفتوح — الأرقام تقديرية حتى الإغلاق</Badge>}
        <span className="flex-1" />
        <a href={`/admin/team/export?month=${month}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-gold-deep underline-offset-4 hover:underline">
          تصدير Excel (CSV)
        </a>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="الدخل" value={money(p.income)} />
        <Stat label="المصاريف" value={money(p.expenses)} />
        <Stat label="صافي الربح" value={money(p.profit)} hint={p.profit < 0 ? 'خسارة: تُرحّل وتُخصم من أرباح الأشهر القادمة' : undefined} />
        <Stat label="القابل للتوزيع" value={money(p.distributable)} hint={p.lossCarryIn > 0 ? `بعد خصم خسارة سابقة ${money(p.lossCarryIn)}` : 'يوزّع على الأقسام حسب نسبها'} />
        <Stat label="في الصندوق الآن" value={money(overview.cashOnHand)} hint="كل الدخل − المصاريف − الدفعات للأعضاء" />
        <Stat label="مستحق للأعضاء" value={money(overview.totalDue)} hint="من الأشهر المغلقة ولم يُدفع بعد" />
      </section>

      {p.status === 'open' && (
        <section className="card flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-navy">إغلاق الشهر</p>
            <p className="text-sm text-muted">{p.closeBlockedReason ?? 'يثبّت الأرقام وحصة كل عضو، ويمنع أي تعديل على مهام وحركات هذا الشهر. لا يمكن التراجع.'}</p>
          </div>
          {p.closable && (
            <ActionButton variant="night" size="md" action={closeMonth.bind(null, month)} confirm={`إغلاق ${monthLabelAr(month)} نهائياً وتثبيت الحصص؟`}>
              إغلاق {monthLabelAr(month)}
            </ActionButton>
          )}
        </section>
      )}

      <section>
        <SectionHeader title="توزيع الأرباح على الأقسام" />
        {p.departments.length === 0 ? (
          <EmptyState title="لا توجد أقسام بعد" hint="أضف الأقسام ونسبها من «الأقسام والأعضاء»." />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {p.departments.map((d) => (
              <article key={d.departmentId} className="card flex flex-col gap-3 p-5">
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-navy">{d.name}</h3>
                  <span className="text-sm text-muted">
                    {pct(d.shareBps)}، {number(d.points)} نقطة
                  </span>
                </header>
                <p className="font-display text-2xl font-bold text-gold-deep tabular-nums">{money(d.pool)}</p>
                {d.carryIn > 0 && <p className="text-xs text-muted">منها {money(d.carryIn)} مرحّلة من الشهر السابق</p>}
                {d.members.length === 0 ? (
                  <p className="rounded-2xl bg-ivory p-3 text-sm text-muted">لا مهام معتمدة — تبقى حصة القسم ({money(d.carryOut)}) للشهر القادم.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-right text-muted">
                      <tr>
                        <th className="py-1 font-medium">العضو</th>
                        <th className="py-1 font-medium">النقاط</th>
                        <th className="py-1 text-left font-medium">حصته</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand/70">
                      {d.members.map((m) => (
                        <tr key={m.user.id}>
                          <td className="py-2 font-semibold">{nameOf(m.user)}</td>
                          <td className="py-2 tabular-nums text-muted">
                            {number(m.points)} من {number(d.points)}
                          </td>
                          <td className="py-2 text-left font-bold text-navy tabular-nums">{money(m.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Breakdown title="الدخل حسب المصدر" rows={p.incomeByCategory} tone="text-success" />
        <Breakdown title="المصاريف حسب النوع" rows={p.expensesByCategory} tone="text-danger" />
      </section>
      {p.pendingTasks > 0 && (
        <Link href={`/admin/team?tab=tasks&month=${month}`} className="card flex items-center justify-between p-4 font-semibold text-navy hover:shadow-lg">
          {number(p.pendingTasks)} مهام بانتظار الاعتماد — لا تُحسب حتى تُعتمد <span aria-hidden="true">‹</span>
        </Link>
      )}
    </>
  );
}

function Breakdown({ title, rows, tone }: { title: string; rows: { category: keyof typeof LEDGER_CATEGORY_LABEL; amount: number }[]; tone: string }) {
  return (
    <div className="card p-5">
      <SectionHeader title={title} />
      {rows.length === 0 ? (
        <p className="text-sm text-muted">لا حركات بعد.</p>
      ) : (
        <ul className="divide-y divide-sand/70 text-sm">
          {rows.map((r) => (
            <li key={r.category} className="flex justify-between py-2">
              <span>{LEDGER_CATEGORY_LABEL[r.category]}</span>
              <span className={`font-bold tabular-nums ${tone}`}>{money(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskRow({ t, review }: { t: TeamTask; review?: boolean }) {
  const tone = t.status === 'approved' ? 'success' : t.status === 'rejected' ? 'danger' : 'gold';
  return (
    <li className="flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-navy">{t.title}</p>
        <p className="text-sm text-muted">
          {nameOf(t.assignee)} · {t.departmentName} · {t.doneOn}
          {t.reviewNote && ` · «${t.reviewNote}»`}
        </p>
      </div>
      <Badge tone="navy">{number(t.points)} نقطة</Badge>
      <Badge tone={tone}>{TASK_STATUS_LABEL[t.status]}</Badge>
      {review && t.status === 'proposed' && !t.locked && <ReviewButtons taskId={t.id} />}
      {!t.locked && (
        <ActionButton variant="ghost" action={deleteTask.bind(null, t.id)} confirm={`حذف «${t.title}»؟`}>
          حذف
        </ActionButton>
      )}
    </li>
  );
}

async function TasksTab({ month, today }: { month: string; today: string }) {
  const [tasks, deps] = await Promise.all([api<TeamTask[]>('/team/tasks', { query: { month } }), api<TeamDepartment[]>('/team/departments')]);
  const pending = tasks.filter((t) => t.status === 'proposed');
  const rest = tasks.filter((t) => t.status !== 'proposed');
  const formDeps = deps
    .filter((d) => d.active)
    .map((d) => ({ id: d.id, name: d.name, members: d.members.filter((m) => m.active).map((m) => ({ userId: m.user.id, name: nameOf(m.user) })) }))
    .filter((d) => d.members.length > 0);
  return (
    <>
      <section className="card p-5">
        <SectionHeader title="إدخال مهمة منجزة" />
        <TaskForm departments={formDeps} today={today} canAssign submitLabel="تسجيل المهمة (معتمدة)" />
      </section>
      <section>
        <SectionHeader title={`بانتظار الاعتماد (${number(pending.length)})`} />
        {pending.length === 0 ? (
          <EmptyState title="لا مهام معلّقة" />
        ) : (
          <ul className="card divide-y divide-sand/70">
            {pending.map((t) => (
              <TaskRow key={t.id} t={t} review />
            ))}
          </ul>
        )}
      </section>
      <section>
        <SectionHeader title={`مهام ${monthLabelAr(month)} (${number(rest.length)})`} />
        {rest.length === 0 ? (
          <EmptyState title="لا مهام في هذا الشهر" />
        ) : (
          <ul className="card divide-y divide-sand/70">
            {rest.map((t) => (
              <TaskRow key={t.id} t={t} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function MoneyTab({ month, today }: { month: string; today: string }) {
  const [entries, period] = await Promise.all([api<LedgerEntry[]>('/admin/team/ledger', { query: { month } }), api<PeriodSummary>(`/admin/team/periods/${month}`)]);
  const open = period.status === 'open';
  return (
    <>
      {open && (
        <section className="card p-5">
          <SectionHeader title="تسجيل حركة مالية" />
          <LedgerForm today={today} />
        </section>
      )}
      <section>
        <SectionHeader title={`حركات ${monthLabelAr(month)}`} />
        <div className="mb-3 flex flex-wrap gap-3 text-sm">
          <Badge tone="success">دخل {money(period.income)}</Badge>
          <Badge tone="danger">مصاريف {money(period.expenses)}</Badge>
          <Badge tone="navy">ربح {money(period.profit)}</Badge>
          {period.payouts > 0 && <Badge>دُفع للأعضاء {money(period.payouts)}</Badge>}
        </div>
        {entries.length === 0 ? (
          <EmptyState title="لا حركات في هذا الشهر" />
        ) : (
          <ul className="card divide-y divide-sand/70">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                <span className={`w-28 shrink-0 text-lg font-bold tabular-nums ${e.kind === 'income' ? 'text-success' : 'text-danger'}`}>
                  {e.kind === 'income' ? '+' : '−'}
                  {lira(e.amount)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">
                    {LEDGER_CATEGORY_LABEL[e.category]}
                    {e.counterparty && <span className="font-normal text-muted"> · {e.counterparty}</span>}
                  </p>
                  <p className="text-sm text-muted">
                    {e.occurredOn} · {PAYMENT_METHOD_LABEL[e.method]}
                    {e.note && ` · ${e.note}`} · سجّلها {nameOf(e.recordedBy)}
                  </p>
                </div>
                {e.source !== 'manual' && <Badge tone="gold">تلقائي من المنصة</Badge>}
                {open && e.source === 'manual' && (
                  <ActionButton variant="ghost" action={deleteLedgerEntry.bind(null, e.id)} confirm="حذف هذه الحركة؟">
                    حذف
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function PayoutsTab({ today }: { today: string }) {
  const [balances, payouts] = await Promise.all([api<MemberBalance[]>('/admin/team/balances'), api<Payout[]>('/admin/team/payouts')]);
  return (
    <>
      <section>
        <SectionHeader title="أرصدة الأعضاء" />
        <p className="mb-3 text-sm text-muted">المستحق = حصص الأشهر المغلقة − ما دُفع. لا يمكن دفع أكثر من المستحق.</p>
        {balances.length === 0 ? (
          <EmptyState title="لا أعضاء بعد" />
        ) : (
          <ul className="flex flex-col gap-3">
            {balances.map((b) => (
              <li key={b.user.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-navy">{nameOf(b.user)}</p>
                    <p className="text-sm text-muted">{b.departments.join('، ') || 'خارج الفريق حالياً'}</p>
                  </div>
                  <span className="text-sm text-muted">
                    استحق {money(b.earned)} · قبض {money(b.paid)}
                  </span>
                  <Badge tone={b.due > 0 ? 'gold' : 'neutral'}>المستحق {money(b.due)}</Badge>
                </div>
                {b.due > 0 && (
                  <details className="mt-3">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gold-deep">تسجيل دفعة</summary>
                    <div className="pt-2">
                      <PayoutForm userId={b.user.id} due={b.due} today={today} />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <SectionHeader title="سجل الدفعات" />
        {payouts.length === 0 ? (
          <EmptyState title="لا دفعات بعد" />
        ) : (
          <ul className="card divide-y divide-sand/70">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <span className="flex-1 font-semibold text-navy">{nameOf(p.user)}</span>
                <span className="text-muted">
                  {p.paidOn} · {PAYMENT_METHOD_LABEL[p.method]}
                  {p.reference && ` · ${p.reference}`}
                </span>
                <span className="font-bold tabular-nums text-navy">{money(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function SetupTab() {
  const deps = await api<TeamDepartment[]>('/team/departments');
  const active = deps.filter((d) => d.active);
  const hasDemo = deps.some((d) => d.members.some((m) => /^\+9639000000(2[0-6])$/.test(m.user.phone)));
  return (
    <>
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <SectionHeader title="نسب الأقسام من الربح" />
          {active.length ? <SharesForm key={active.map((d) => `${d.id}:${d.shareBps}`).join()} departments={active} /> : <p className="text-sm text-muted">أضف قسماً أولاً.</p>}
        </div>
        <div className="flex flex-col gap-4">
          <div className="card p-5">
            <DepartmentForm />
          </div>
          {active.length > 0 && (
            <div className="card p-5">
              <SectionHeader title="إضافة عضو" />
              <MemberForm departments={active} />
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        {deps.map((d) => (
          <article key={d.id} className={`card p-5 ${d.active ? '' : 'opacity-70'}`}>
            <header className="mb-3 flex flex-wrap items-center gap-3">
              <h3 className="text-lg font-bold text-navy">{d.name}</h3>
              <Badge tone="gold">{pct(d.shareBps)}</Badge>
              {!d.active && <Badge>موقوف</Badge>}
              <span className="flex-1" />
              <ActionButton variant="ghost" action={setDepartmentActive.bind(null, d.id, !d.active)} confirm={d.active ? `إيقاف قسم ${d.name}؟ (تُصفّر نسبته عند حفظ النسب)` : undefined}>
                {d.active ? 'إيقاف القسم' : 'تفعيل'}
              </ActionButton>
            </header>
            {d.members.length === 0 ? (
              <p className="text-sm text-muted">لا أعضاء.</p>
            ) : (
              <ul className="divide-y divide-sand/70">
                {d.members.map((m) => (
                  <li key={m.id} className={`flex flex-wrap items-center gap-3 py-2 ${m.active ? '' : 'opacity-60'}`}>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-navy">{nameOf(m.user)}</span>{' '}
                      <span dir="ltr" className="text-sm text-muted">
                        {localPhone(m.user.phone)}
                      </span>
                    </span>
                    {m.isHead && <Badge tone="navy">رئيس القسم</Badge>}
                    {!m.active && <Badge>خارج الفريق</Badge>}
                    <ActionButton variant="ghost" action={updateMember.bind(null, m.id, { isHead: !m.isHead })}>
                      {m.isHead ? 'إلغاء الرئاسة' : 'تعيين رئيساً'}
                    </ActionButton>
                    <ActionButton variant="ghost" action={updateMember.bind(null, m.id, { active: !m.active })} confirm={m.active ? `إخراج ${nameOf(m.user)} من القسم؟ يبقى مستحقه السابق.` : undefined}>
                      {m.active ? 'إخراج' : 'إرجاع'}
                    </ActionButton>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </section>

      {hasDemo && (
        <section className="card flex flex-wrap items-center gap-4 border border-danger/30 p-5">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-navy">البيانات التجريبية</p>
            <p className="text-sm text-muted">أعضاء ومهام ومبالغ للتجربة فقط. امسحها قبل البدء الفعلي — تبقى الأقسام ونسبها.</p>
          </div>
          <ActionButton variant="danger" size="md" action={clearTeamDemo} confirm="مسح كل البيانات التجريبية (المهام، الحركات المالية، الأعضاء التجريبيين)؟">
            مسح البيانات التجريبية
          </ActionButton>
        </section>
      )}
    </>
  );
}
