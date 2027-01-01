import { type AdminLoyaltyStats, type AdminReferralStats, type Coupon, type LoyaltySettings, pointsFor, pointsValue, type PromoBanner, PROMO_PLACEMENT_LABEL, type ReferralSettings } from '@dari/contracts';
import type { Metadata } from 'next';
import { deletePromo, togglePromo } from '@/actions/growth';
import { toggleDariCode } from '@/actions/marketing';
import { CouponForm } from '@/components/marketing/coupon-form';
import { CouponList } from '@/components/marketing/coupon-list';
import { Badge, EmptyState, PageHeader, SectionHeader, Stat } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { api } from '@/lib/api';
import { countText, localPhone, money, number, percent } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { LoyaltyForm, PromoForm, ReferralSettingsForm } from './marketing-forms';

export const metadata: Metadata = { title: 'العروض والنمو' };

const live = (p: PromoBanner) => p.active && (!p.startsAt || new Date(p.startsAt) <= new Date()) && (!p.endsAt || new Date(p.endsAt) > new Date());

/** Growth: in-app banners, Dari's own codes, points and «داري بلس», and the invite-a-friend programme. */
export default async function MarketingPage() {
  await requirePermission('/admin/marketing', 'marketing.manage');
  const [promos, stats, settings, codes, terms, loyalty] = await Promise.all([
    api<PromoBanner[]>('/admin/promos'),
    api<AdminReferralStats>('/admin/referrals'),
    api<ReferralSettings>('/admin/referrals/settings'),
    api<Coupon[]>('/admin/codes'),
    api<LoyaltySettings>('/loyalty/terms'),
    api<AdminLoyaltyStats>('/admin/loyalty'),
  ]);
  /** What the saved numbers give on a round order. */
  const SAMPLE = 100_000;
  const earned = pointsFor(SAMPLE, { ...terms, points: { ...terms.points, enabled: true } }, false);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="العروض والنمو" subtitle="الأكواد، النقاط، داري بلس، الإعلانات، والدعوات" />

      <section>
        <SectionHeader title="أكواد داري" count={codes.filter((c) => c.isActive).length} />
        <p className="mb-3 text-sm text-muted">تعمل في كل المحلات، وداري تدفع قيمتها. المحل يقبض حقه كاملاً.</p>
        <CouponList coupons={codes} toggle={toggleDariCode} />
        <div className="card p-5"><CouponForm businessId={null} /></div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader title="النقاط وداري بلس" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="مشتركو بلس" value={number(loyalty.subscribers)} hint={`${number(loyalty.renewing)} يتجدد تلقائياً`} />
          <Stat label="دخل الاشتراك" value={money(loyalty.plusIncome)} hint="آخر 30 يوماً" />
          <Stat label="كلفة توصيلاتهم" value={money(loyalty.plusCost)} hint={`${countText(loyalty.plusDeliveries, 'delivery')} في 30 يوماً`} />
          <Stat label="نقاط عند الناس" value={number(loyalty.pointsHeld)} hint={`تساوي ${money(pointsValue(loyalty.pointsHeld, terms))}`} />
        </div>
        <div className="card p-5">
          <p className="mb-4 text-sm text-muted">
            بالأرقام المحفوظة: طلب بـ {money(SAMPLE)} يكسب {number(earned)} نقطة قيمتها {money(pointsValue(earned, terms))} ({percent(pointsValue(earned, terms) / SAMPLE)}). تدفعها داري عند تحويلها إلى رصيد.
          </p>
          <LoyaltyForm settings={terms} />
        </div>
      </section>


      <section>
        <SectionHeader title="الإعلانات" count={promos.filter(live).length} />
        {promos.length === 0 ? (
          <EmptyState title="لا إعلانات بعد" hint="أضف أول بانر يظهر في الصفحة الرئيسية للتطبيق" />
        ) : (
          <ul className="card mb-4 divide-y divide-sand">
            {promos.map((p) => (
              <li key={p.id} className={`flex flex-wrap items-center gap-3 p-4 ${live(p) ? '' : 'opacity-60'}`}>
                <span className={`size-3 rounded-full ${p.tone === 'gold' ? 'bg-gold' : p.tone === 'ivory' ? 'bg-ivory ring-1 ring-sand' : 'bg-navy'}`} />
                <div className="min-w-48 flex-1">
                  <p className="font-semibold text-navy">
                    {p.title} <Badge>{PROMO_PLACEMENT_LABEL[p.placement]}</Badge> {live(p) ? <Badge tone="success">يظهر الآن</Badge> : <Badge>متوقف</Badge>}
                  </p>
                  {p.subtitle && <p className="text-sm text-muted">{p.subtitle}</p>}
                </div>
                <span className="text-sm text-muted">
                  {number(p.impressions)} ظهور، {number(p.clicks)} ضغطة{p.impressions ? ` (${percent(p.clicks / p.impressions)})` : ''}
                </span>
                <form action={togglePromo.bind(null, p)}>
                  <SubmitButton size="sm" variant="secondary">{p.active ? 'إيقاف' : 'تشغيل'}</SubmitButton>
                </form>
                <form action={deletePromo.bind(null, p.id)}>
                  <SubmitButton size="sm" variant="ghost">حذف</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
        <div className="card p-5">
          <SectionHeader title="إعلان جديد" />
          <PromoForm />
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeader title="ادعُ صديقاً" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="رموز مُدخلة" value={number(stats.redeemed)} />
          <Stat label="مكافآت مدفوعة" value={number(stats.rewarded)} hint="بعد أول طلب أو مشوار" />
          <Stat label="كلفة البرنامج" value={money(stats.paid)} />
          <Stat label="تكلفة الزبون الجديد" value={stats.rewarded ? money(Math.round(stats.paid / stats.rewarded)) : '—'} />
        </div>
        {stats.top.length > 0 && (
          <ul className="card divide-y divide-sand text-sm">
            {stats.top.map((t) => (
              <li key={t.id} className="flex items-center gap-3 p-3">
                <span className="font-semibold text-navy">{t.name ?? 'بدون اسم'}</span>
                <span className="text-muted" dir="ltr">{localPhone(t.phone)}</span>
                <span className="ms-auto text-muted">دعا {number(t.invited)} · كسب {number(t.rewarded)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="card p-5">
          <p className="mb-3 text-sm text-muted">يحصل الطرفان على رصيد في المحفظة عندما يكمل الصديق أول طلب أو مشوار، فلا قيمة للحسابات الوهمية.</p>
          <ReferralSettingsForm settings={settings} />
        </div>
      </section>
    </div>
  );
}
