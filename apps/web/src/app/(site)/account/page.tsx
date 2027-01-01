import { BUSINESS_ROLE_LABEL, hasPlatformPermission, type LoyaltySettings, type Membership, PLATFORM_ROLE_LABEL, type PlatformPermission, type UserProfile } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { logout } from '@/actions/auth';
import { ServiceTile } from '@/components/brand/service-icon';
import { SubmitButton } from '@/components/ui/submit-button';
import { Badge, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { requireUser } from '@/lib/guards';
import { DeleteAccountForm } from './delete-account-form';
import { ProfileForm } from './profile-form';
import { localPhone } from '@/lib/format';

export const metadata: Metadata = { title: 'حسابي' };

const LINKS = [
  { href: '/wallet', label: 'محفظة داري' },
  { href: '/orders', label: 'طلباتي' },
  { href: '/delivery', label: 'اطلب أي شيء: توصيلاتي' },
  { href: '/go', label: 'وصّلني: سيارة ومشاويري' },
  { href: '/account/addresses', label: 'عناويني' },
  { href: '/bookings', label: 'حجوزاتي' },
  { href: '/services', label: 'طلبات الخدمات' },
  { href: '/account/favorites', label: 'المفضلة والمتابعات' },
  { href: '/tickets', label: 'تذاكري' },
  { href: '/account/listings', label: 'إعلاناتي العقارية' },
  { href: '/account/notifications', label: 'الإشعارات' },
  { href: '/account/security', label: 'الدخول والأمان: كلمة السر وتلغرام' },
  { href: '/help', label: 'المساعدة والشكاوى' },
  { href: '/merchant', label: 'لوحة التاجر — Merchant OS' },
];

export default async function AccountPage() {
  const session = await requireUser('/account');
  const [me, memberships, team, loyalty] = await Promise.all([
    api<UserProfile>('/me'),
    api<Membership[]>('/me/businesses'),
    api<{ isMember: boolean; isAdmin: boolean }>('/team/access').catch(() => ({ isMember: false, isAdmin: false })),
    api<LoyaltySettings>('/loyalty/terms').catch(() => null),
  ]);
  const can = (p: PlatformPermission) => hasPlatformPermission(session, p);
  const moreLinks = [
    loyalty?.points.enabled || loyalty?.plus.enabled ? { href: '/account/rewards', label: 'نقاطي وداري بلس' } : null,
    { href: '/courier', label: can('delivery.work') ? 'لوحة المندوب' : 'وصّل مع داري' },
    { href: '/drive', label: 'انقل الركاب بسيارتك' },
    can('dashboard.view') ? { href: '/admin', label: 'لوحة الإدارة' } : null,
    can('team.manage') || can('finance.view') ? { href: '/admin/team', label: 'فريق داري: المهام والأرباح' } : null,
    team.isMember && !can('team.manage') ? { href: '/team', label: 'فريق داري: مهامي وأرباحي' } : null,
    can('content.publish') ? { href: '/editor', label: 'تحرير الأخبار' } : null,
  ].filter((l): l is { href: string; label: string } => l !== null);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <PageHeader title={me.name ?? 'حسابي'} subtitle={localPhone(me.phone)}>
        {me.role !== 'citizen' && <Badge tone="navy">{PLATFORM_ROLE_LABEL[me.role]}</Badge>}
      </PageHeader>
      <section className="card p-5">
        <ProfileForm name={me.name} />
      </section>

      <nav className="card divide-y divide-sand/70">
        {[...LINKS, ...moreLinks].map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center justify-between p-4 font-medium hover:bg-ivory">
            {l.label} <span aria-hidden="true" className="text-muted">‹</span>
          </Link>
        ))}
      </nav>

      {memberships.length > 0 && (
        <section>
          <SectionHeader title="أنشطتي التجارية" />
          <ul className="flex flex-col gap-2">
            {memberships.map((m) => (
              <li key={m.business.id}>
                <Link href={`/merchant/${m.business.id}`} className="card flex items-center gap-3 p-3 hover:shadow-lg">
                  <ServiceTile vertical={m.business.vertical} size="sm" />
                  <span className="flex-1 font-semibold text-navy">{m.business.name}</span>
                  <Badge>{BUSINESS_ROLE_LABEL[m.role]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionHeader title="بياناتي وخصوصيتي" />
        <div className="card divide-y divide-sand/70">
          <a href="/account/export" download className="flex items-center justify-between p-4 font-medium hover:bg-ivory">
            نزّل نسخة من بياناتي <span aria-hidden="true" className="text-muted">↓</span>
          </a>
          <Link href="/privacy" className="flex items-center justify-between p-4 font-medium hover:bg-ivory">
            سياسة الخصوصية <span aria-hidden="true" className="text-muted">‹</span>
          </Link>
          <Link href="/terms" className="flex items-center justify-between p-4 font-medium hover:bg-ivory">
            شروط الاستخدام <span aria-hidden="true" className="text-muted">‹</span>
          </Link>
          <DeleteAccountForm />
        </div>
      </section>

      <form action={logout}>
        <SubmitButton variant="danger" className="w-full">تسجيل الخروج</SubmitButton>
      </form>
    </div>
  );
}
