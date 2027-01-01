import { localDate, monthLabelAr, PAYMENT_METHOD_LABEL, TASK_STATUS_LABEL, TEAM_TIME_ZONE, type TeamDepartment, type TeamMe, type TeamTask } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { deleteTask } from '@/actions/team';
import { ActionButton, ReviewButtons, TaskForm } from '@/components/team/team-forms';
import { Badge, EmptyState, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, money, number } from '@/lib/format';
import { requireUser } from '@/lib/guards';

export const metadata: Metadata = { title: 'فريق داري' };

const nameOf = (p: { name: string | null; phone: string }) => p.name ?? localPhone(p.phone);

/** A team member's page: what they earned, this month so far, their tasks — and, for heads, the review queue. */
export default async function TeamPage() {
  const session = await requireUser('/team');
  const access = await api<{ isMember: boolean; isHead: boolean; isAdmin: boolean }>('/team/access');
  if (!access.isMember) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="فريق داري" />
        <EmptyState title="هذه الصفحة لأعضاء فريق داري" hint="إذا كنت في الفريق، اطلب من الإدارة إضافة رقمك إلى قسمك.">
          {access.isAdmin && (
            <Link href="/admin/team" className="font-semibold text-gold-deep underline">
              لوحة إدارة الفريق ‹
            </Link>
          )}
        </EmptyState>
      </div>
    );
  }
  const [me, deps, tasks] = await Promise.all([api<TeamMe>('/team/me'), api<TeamDepartment[]>('/team/departments'), api<TeamTask[]>('/team/tasks')]);
  const today = localDate(new Date(), TEAM_TIME_ZONE);
  const heads = new Set(me.memberships.filter((m) => m.isHead).map((m) => m.departmentId));
  const mine = tasks.filter((t) => t.assignee.id === session.id);
  const toReview = tasks.filter((t) => t.status === 'proposed' && t.assignee.id !== session.id && heads.has(t.departmentId));
  const expected = me.current.reduce((a, c) => a + c.expected, 0);
  const myPoints = me.current.reduce((a, c) => a + c.points, 0);

  // Heads (and admins) log work for colleagues; members propose their own.
  const ownDeps = deps.map((d) => ({ id: d.id, name: d.name, members: [{ userId: session.id, name: 'أنا' }] }));
  const headDeps = deps
    .filter((d) => access.isAdmin || heads.has(d.id))
    .map((d) => ({ id: d.id, name: d.name, members: d.members.filter((m) => m.active && m.user.id !== session.id).map((m) => ({ userId: m.user.id, name: nameOf(m.user) })) }))
    .filter((d) => d.members.length > 0);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <PageHeader title="فريق داري" subtitle={me.memberships.map((m) => `${m.departmentName}${m.isHead ? ' (رئيس القسم)' : ''}`).join(' · ')}>
        {access.isAdmin && (
          <Link href="/admin/team" className="inline-flex min-h-10 items-center text-sm font-semibold text-gold-deep underline-offset-4 hover:underline">
            لوحة الإدارة ‹
          </Link>
        )}
      </PageHeader>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={`المتوقع لـ${monthLabelAr(me.month)}`} value={money(expected)} hint={`${number(myPoints)} نقطة معتمدة — يتغيّر حتى إغلاق الشهر`} />
        <Stat label="مستحق لك" value={money(me.balance.due)} hint="من الأشهر المغلقة ولم تقبضه" />
        <Stat label="قبضت حتى الآن" value={money(me.balance.paid)} />
      </section>

      {me.current.length > 1 && (
        <ul className="card divide-y divide-sand/70 text-sm">
          {me.current.map((c) => (
            <li key={c.departmentId} className="flex justify-between p-3">
              <span>{me.memberships.find((m) => m.departmentId === c.departmentId)?.departmentName}</span>
              <span className="text-muted">
                {number(c.points)} من {number(c.departmentPoints)} نقطة · <b className="text-navy">{money(c.expected)}</b>
              </span>
            </li>
          ))}
        </ul>
      )}

      {toReview.length > 0 && (
        <section>
          <SectionHeader title={`بانتظار اعتمادك (${number(toReview.length)})`} />
          <ul className="card divide-y divide-sand/70">
            {toReview.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{t.title}</p>
                  <p className="text-sm text-muted">
                    {nameOf(t.assignee)} · {t.doneOn}
                  </p>
                </div>
                <Badge tone="navy">{number(t.points)} نقطة</Badge>
                <ReviewButtons taskId={t.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-5">
        <SectionHeader title="سجّل مهمة أنجزتها" />
        <p className="mb-3 text-sm text-muted">تُحسب في حصتك بعد أن يعتمدها رئيس القسم.</p>
        <TaskForm departments={ownDeps} today={today} canAssign={false} submitLabel="إرسال للاعتماد" />
      </section>

      {headDeps.length > 0 && (
        <section className="card p-5">
          <SectionHeader title="سجّل مهمة لزميل في قسمك" />
          <TaskForm departments={headDeps} today={today} canAssign submitLabel="تسجيل (معتمدة)" />
        </section>
      )}

      <section>
        <SectionHeader title="مهامي" />
        {mine.length === 0 ? (
          <EmptyState title="لم تسجّل مهام بعد" />
        ) : (
          <ul className="card divide-y divide-sand/70">
            {mine.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{t.title}</p>
                  <p className="text-sm text-muted">
                    {t.departmentName} · {t.doneOn}
                    {t.reviewNote && ` · «${t.reviewNote}»`}
                  </p>
                </div>
                <Badge tone="navy">{number(t.points)} نقطة</Badge>
                <Badge tone={t.status === 'approved' ? 'success' : t.status === 'rejected' ? 'danger' : 'gold'}>{TASK_STATUS_LABEL[t.status]}</Badge>
                {t.status !== 'approved' && !t.locked && (
                  <ActionButton variant="ghost" action={deleteTask.bind(null, t.id)} confirm="حذف المهمة؟">
                    حذف
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {(me.history.length > 0 || me.payouts.length > 0) && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="card p-5">
            <SectionHeader title="حصصي من الأشهر المغلقة" />
            <ul className="divide-y divide-sand/70 text-sm">
              {me.history.map((h) => (
                <li key={`${h.month}-${h.departmentId}`} className="flex justify-between py-2">
                  <span>
                    {monthLabelAr(h.month)} <span className="text-muted">· {h.departmentName}، {number(h.points)} نقطة</span>
                  </span>
                  <b className="tabular-nums text-navy">{money(h.amount)}</b>
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <SectionHeader title="ما قبضته" />
            <ul className="divide-y divide-sand/70 text-sm">
              {me.payouts.map((p) => (
                <li key={p.id} className="flex justify-between py-2">
                  <span>
                    {p.paidOn} <span className="text-muted">· {PAYMENT_METHOD_LABEL[p.method]}</span>
                  </span>
                  <b className="tabular-nums text-navy">{money(p.amount)}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
