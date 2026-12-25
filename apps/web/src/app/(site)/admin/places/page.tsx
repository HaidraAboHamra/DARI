import { addDays, type AdminPlacesPage, type AdminSuggestion, type DutyTable, localDate, type MapLayerInfo, MAX_DUTY_DAYS_AHEAD, type Page, type PlacesSync, type SuggestionStatus, weekdayOf } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DutyDayForm } from '@/components/places/admin-forms';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, Input, PageHeader, Select } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { WEEKDAYS_AR } from '@/lib/weekdays';

export const metadata: Metadata = { title: 'أماكن الخريطة' };

const TABS = [
  { id: 'suggestions', label: 'الاقتراحات' },
  { id: 'places', label: 'الأماكن' },
  { id: 'duty', label: 'مناوبات الصيدليات' },
] as const;
type Search = Partial<Record<'tab' | 'status' | 'cursor' | 'q' | 'layer' | 'page' | 'from' | 'done', string>>;

const tabClass = (on: boolean) => `flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors ${on ? 'bg-navy text-champagne' : 'bg-white text-navy ring-1 ring-sand hover:ring-gold'}`;
const DONE: Record<string, string> = { approved: 'قُبل الاقتراح وحُفظ المكان، ووصل إشعار لصاحبه.', rejected: 'رُفض الاقتراح، ووصل السبب لصاحبه.' };

export default async function PlacesAdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requirePermission('/admin/places', 'places.manage');
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? 'suggestions';
  const [{ pending }, map] = await Promise.all([
    api<{ pending: number }>('/admin/map/suggestions/count', { query: { city: config.city } }),
    api<PlacesSync>('/map/places', { query: { city: config.city } }),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="أماكن الخريطة" subtitle="راجع اقتراحات الناس، وعدّل الأماكن، واملأ جدول المناوبات" />
      <nav aria-label="أقسام أماكن الخريطة" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <Link key={t.id} href={`/admin/places?tab=${t.id}`} aria-current={t.id === tab ? 'page' : undefined} className={tabClass(t.id === tab)}>
            {t.label}
            {t.id === 'suggestions' && pending > 0 && ` (${pending})`}
          </Link>
        ))}
      </nav>
      {sp.done && DONE[sp.done] && (
        <p role="status" className="rounded-2xl bg-success/10 px-4 py-3 text-sm font-medium text-success">
          {DONE[sp.done]}
        </p>
      )}
      {tab === 'suggestions' && <Suggestions sp={sp} />}
      {tab === 'places' && <Places sp={sp} layers={map.layers} />}
      {tab === 'duty' && <Duty sp={sp} timeZone={map.timeZone} />}
    </div>
  );
}

const STATUS_TABS: { id: SuggestionStatus; label: string }[] = [
  { id: 'pending', label: 'تنتظر' },
  { id: 'approved', label: 'مقبولة' },
  { id: 'rejected', label: 'مرفوضة' },
];

async function Suggestions({ sp }: { sp: Search }) {
  const status = STATUS_TABS.find((s) => s.id === sp.status)?.id ?? 'pending';
  const list = await api<Page<AdminSuggestion>>('/admin/map/suggestions', { query: { city: config.city, status, cursor: sp.cursor, limit: 20 } });
  return (
    <section className="flex flex-col gap-3">
      <div className="flex gap-4">
        {STATUS_TABS.map((s) => (
          <Link key={s.id} href={`/admin/places?status=${s.id}`} aria-current={s.id === status ? 'page' : undefined} className={`inline-flex min-h-11 items-center text-sm font-semibold ${s.id === status ? 'text-navy underline decoration-gold decoration-2 underline-offset-8' : 'text-muted'}`}>
            {s.label}
          </Link>
        ))}
      </div>
      {!list.items.length ? (
        <EmptyState title={status === 'pending' ? 'لا اقتراحات تنتظر' : 'لا شيء هنا بعد'} hint={status === 'pending' ? 'ما يرسله الناس من الخريطة يظهر هنا، ولا يُنشر قبل موافقتك.' : undefined} />
      ) : (
        <ul className="card divide-y divide-sand/70">
          {list.items.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/places/suggestions/${s.id}`} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">{s.title}</span>
                  <span className="line-clamp-1 text-sm text-muted">{s.reviewNote ?? s.note ?? s.proposal.addressHint ?? s.sender.name ?? 'بلا ملاحظة'}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={s.gone ? 'danger' : s.kind === 'new' ? 'gold' : 'neutral'}>{s.gone ? 'لم يعد موجوداً' : s.kind === 'new' ? 'مكان جديد' : 'تصحيح'}</Badge>
                  <span className="text-xs text-muted">{timeAgo(s.createdAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list.nextCursor && (
        <ButtonLink href={`/admin/places?status=${status}&cursor=${encodeURIComponent(list.nextCursor)}`} variant="secondary">
          المزيد
        </ButtonLink>
      )}
    </section>
  );
}

async function Places({ sp, layers }: { sp: Search; layers: MapLayerInfo[] }) {
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const list = await api<AdminPlacesPage>('/admin/map/places', { query: { city: config.city, q: sp.q, layer: sp.layer, page } });
  const label = new Map(layers.map((l) => [l.slug, l.nameAr]));
  const href = (p: number) => `/admin/places?${new URLSearchParams({ tab: 'places', ...(sp.q && { q: sp.q }), ...(sp.layer && { layer: sp.layer }), page: String(p) })}`;
  return (
    <section className="flex flex-col gap-3">
      <form action="/admin/places" className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_12rem_auto_auto]">
        <input type="hidden" name="tab" value="places" />
        <Input type="search" name="q" defaultValue={sp.q} placeholder="ابحث باسم المكان" aria-label="ابحث باسم المكان" />
        <Select name="layer" defaultValue={sp.layer ?? ''} aria-label="النوع">
          <option value="">كل الأنواع</option>
          {layers.map((l) => (
            <option key={l.slug} value={l.slug}>
              {l.nameAr}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">
          ابحث
        </Button>
        <ButtonLink href="/admin/places/new">+ أضف مكاناً</ButtonLink>
      </form>
      <p className="text-sm text-muted">{list.total} مكان</p>
      {!list.items.length ? (
        <EmptyState title="لا نتائج" hint="جرّب كلمة أخرى أو نوعاً آخر." />
      ) : (
        <ul className="card divide-y divide-sand/70">
          {list.items.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/places/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">{p.name}</span>
                  <span className="line-clamp-1 text-sm text-muted">{[label.get(p.layer), p.addressHint].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {p.status !== 'published' && <Badge tone="danger">مخفي</Badge>}
                  {p.isSample && <Badge tone="gold">تجريبي</Badge>}
                  {!p.openingHours && <Badge>الدوام غير معروف</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between gap-2">
        {page > 1 ? (
          <ButtonLink href={href(page - 1)} variant="secondary">
            السابق
          </ButtonLink>
        ) : (
          <span />
        )}
        {page * list.pageSize < list.total && (
          <ButtonLink href={href(page + 1)} variant="secondary">
            التالي
          </ButtonLink>
        )}
      </div>
    </section>
  );
}

const DAYS_SHOWN = 7;
const dayLabel = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });

async function Duty({ sp, timeZone }: { sp: Search; timeZone: string }) {
  const today = localDate(new Date(), timeZone);
  const last = addDays(today, MAX_DUTY_DAYS_AHEAD - DAYS_SHOWN + 1);
  const asked = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) && !Number.isNaN(Date.parse(sp.from)) ? sp.from : today;
  const from = asked < today ? today : asked > last ? last : asked;
  const table = await api<DutyTable>('/admin/map/duty', { query: { city: config.city, from, to: addDays(from, DAYS_SHOWN - 1) } });
  if (!table.pharmacies.length) return <EmptyState title="لا صيدليات منشورة على الخريطة" hint="أضف صيدلية وانشرها أولاً، ثم املأ جدول المناوبات." />;
  return (
    <section className="flex flex-col gap-4">
      <p className="text-sm leading-relaxed text-muted">اكتب المناوبات من الجدول الرسمي فقط. اليوم الذي لا تملؤه لا يظهر فيه شيء للناس.</p>
      <div className="flex justify-between gap-2">
        {from > today ? (
          <ButtonLink href={`/admin/places?tab=duty&from=${addDays(from, -DAYS_SHOWN)}`} variant="secondary">
            الأسبوع السابق
          </ButtonLink>
        ) : (
          <span />
        )}
        {from < last && (
          <ButtonLink href={`/admin/places?tab=duty&from=${addDays(from, DAYS_SHOWN)}`} variant="secondary">
            الأسبوع التالي
          </ButtonLink>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {table.days.map((d) => (
          <DutyDayForm key={d.date} day={d} pharmacies={table.pharmacies} title={`${d.date === today ? 'اليوم، ' : ''}${WEEKDAYS_AR[weekdayOf(d.date)]} ${dayLabel.format(new Date(`${d.date}T00:00:00Z`))}`} />
        ))}
      </div>
    </section>
  );
}
