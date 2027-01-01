import {
  type ContactSettings,
  type Page,
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_PRIORITIES,
  SUPPORT_PRIORITY_LABEL,
  SUPPORT_STATUS_LABEL,
  type SupportSummary,
  type SupportTicketRow,
} from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactForm } from '@/components/admin/ops-forms';
import { Badge, EmptyState, PageHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, number, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'الدعم والشكاوى' };

interface Params {
  status?: string;
  priority?: string;
  category?: string;
  assignee?: string;
  overdue?: string;
  q?: string;
  cursor?: string;
}

const PRIORITY_TONE = { urgent: 'danger', high: 'gold', normal: 'neutral', low: 'neutral' } as const;
const VIEWS: { id: string; label: string; q: Record<string, string> }[] = [
  { id: 'active', label: 'المفتوحة', q: { status: 'active' } },
  { id: 'mine', label: 'المسندة لي', q: { status: 'active', assignee: 'me' } },
  { id: 'none', label: 'بلا موظف', q: { status: 'active', assignee: 'none' } },
  { id: 'overdue', label: 'تجاوزت المهلة', q: { status: 'active', overdue: '1' } },
  { id: 'resolved', label: 'المحلولة', q: { status: 'resolved' } },
  { id: 'all', label: 'الكل', q: { status: 'all' } },
];

function dueText(t: SupportTicketRow): string {
  if (t.status === 'resolved' || t.status === 'closed') return '—';
  const m = Math.round((new Date(t.dueAt).getTime() - Date.now()) / 60_000);
  if (m < 0) return `متأخرة ${Math.abs(m) < 60 ? `${Math.abs(m)} د` : `${Math.round(Math.abs(m) / 60)} س`}`;
  return m < 60 ? `${m} د` : `${Math.round(m / 60)} س`;
}

export default async function SupportDesk({ searchParams }: { searchParams: Promise<Params> }) {
  const { can } = await requirePermission('/admin/support', 'support.view');
  const p = await searchParams;
  const query = { status: p.status ?? 'active', priority: p.priority, category: p.category, assignee: p.assignee, overdue: p.overdue ? 'true' : undefined, q: p.q, cursor: p.cursor, limit: 50 };
  const [s, page, contact] = await Promise.all([
    api<SupportSummary>('/admin/support/summary'),
    api<Page<SupportTicketRow>>('/admin/support/tickets', { query }),
    can('settings.manage') ? api<ContactSettings>('/admin/contact') : null,
  ]);
  const status = p.status ?? 'active';
  const view = p.overdue ? 'overdue' : p.assignee === 'me' ? 'mine' : p.assignee === 'none' ? 'none' : ['active', 'resolved', 'all'].includes(status) ? status : undefined;
  const link = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ status: p.status, priority: p.priority, category: p.category, assignee: p.assignee, overdue: p.overdue, q: p.q, ...extra })) if (v) u.set(k, v);
    return `/admin/support?${u}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="الدعم والشكاوى" subtitle="كل تذكرة لها أولوية ومهلة. ابدأ بالعاجلة والمتأخرة." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="مفتوحة" value={number(s.open)} />
        <Stat label="تجاوزت المهلة" value={number(s.overdue)} />
        <Stat label="بلا موظف" value={number(s.unassigned)} />
        <Stat label="مسندة لي" value={number(s.mine)} />
        <Stat label="حُلّت هذا الأسبوع" value={number(s.resolved7d)} hint={s.avgResolutionHours !== null ? `متوسط الحل ${s.avgResolutionHours} ساعة` : undefined} />
      </div>

      <nav aria-label="عرض التذاكر" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            href={`/admin/support?${new URLSearchParams(v.q)}`}
            aria-current={view === v.id ? 'true' : undefined}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold ${view === v.id ? 'bg-navy text-ivory' : 'bg-white ring-1 ring-sand hover:ring-gold'}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      <form action="/admin/support" className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
        {p.status && <input type="hidden" name="status" value={p.status} />}
        {p.assignee && <input type="hidden" name="assignee" value={p.assignee} />}
        {p.overdue && <input type="hidden" name="overdue" value={p.overdue} />}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          بحث
          <input name="q" defaultValue={p.q} placeholder="رقم التذكرة، العنوان، اسم أو جوال العميل" className="h-10 rounded-xl border border-sand bg-white px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          النوع
          <select name="category" defaultValue={p.category ?? ''} className="h-10 rounded-xl border border-sand bg-white px-3 font-normal">
            <option value="">الكل</option>
            {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{SUPPORT_CATEGORY_LABEL[c]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          الأولوية
          <select name="priority" defaultValue={p.priority ?? ''} className="h-10 rounded-xl border border-sand bg-white px-3 font-normal">
            <option value="">الكل</option>
            {SUPPORT_PRIORITIES.map((x) => <option key={x} value={x}>{SUPPORT_PRIORITY_LABEL[x]}</option>)}
          </select>
        </label>
        <button type="submit" className="h-10 rounded-full bg-navy px-5 font-semibold text-ivory">عرض</button>
      </form>

      {page.items.length === 0 ? (
        <EmptyState title="لا تذاكر هنا" hint="عندما يكتب عميل أو سائق أو تاجر للدعم تظهر رسالته هنا" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-ivory/70 text-right text-xs text-muted">
              <tr>
                <th className="p-3 font-semibold">التذكرة</th>
                <th className="p-3 font-semibold">الأولوية</th>
                <th className="p-3 font-semibold">النوع</th>
                <th className="p-3 font-semibold">صاحبها</th>
                <th className="p-3 font-semibold">الموظف</th>
                <th className="p-3 font-semibold">الحالة</th>
                <th className="p-3 font-semibold">المهلة</th>
                <th className="p-3 font-semibold">آخر رسالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/60">
              {page.items.map((t) => (
                <tr key={t.id} className={`hover:bg-ivory/60 ${t.overdue ? 'bg-danger/5' : ''}`}>
                  <td className="p-3">
                    <Link href={`/admin/support/${t.id}`} className="font-semibold text-navy hover:text-gold-deep">
                      <span className="text-muted">#{t.number}</span> {t.subject}
                    </Link>
                  </td>
                  <td className="p-3"><Badge tone={PRIORITY_TONE[t.priority]}>{SUPPORT_PRIORITY_LABEL[t.priority]}</Badge></td>
                  <td className="p-3 text-muted">{SUPPORT_CATEGORY_LABEL[t.category]}</td>
                  <td className="p-3">{t.openedBy.name ?? localPhone(t.openedBy.phone)}</td>
                  <td className="p-3 text-muted">{t.assignee?.name ?? '—'}</td>
                  <td className="p-3 text-muted">{SUPPORT_STATUS_LABEL[t.status]}</td>
                  <td className={`p-3 ${t.overdue ? 'font-bold text-danger' : 'text-muted'}`}>{dueText(t)}</td>
                  <td className="p-3 text-muted">{timeAgo(t.lastMessageAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page.nextCursor && (
        <Link href={link({ cursor: page.nextCursor })} className="self-end rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-sand hover:ring-gold">
          الأقدم ‹
        </Link>
      )}
      {contact && <ContactForm supportPhone={contact.supportPhone} />}
    </div>
  );
}
