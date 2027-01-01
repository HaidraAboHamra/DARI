import { type AccountSecurity, type LoginMethods, SIGN_IN_PROVIDER_LABEL, SIGN_IN_PROVIDERS, type UserProfile } from '@dari/contracts';
import type { Metadata } from 'next';
import { ConfirmPhone, SetPasswordForm, UnlinkButton } from '@/components/auth/security-forms';
import { buttonClass } from '@/components/ui/button';
import { GoogleIcon, TelegramIcon } from '@/components/ui/icons';
import { Badge, FormError, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/guards';

export const metadata: Metadata = { title: 'الدخول والأمان' };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireUser('/account/security');
  const [{ error }, me, security, methods] = await Promise.all([
    searchParams,
    api<UserProfile>('/me'),
    api<AccountSecurity>('/auth/security'),
    api<LoginMethods>('/auth/methods', { authenticated: false }),
  ]);
  const providers = SIGN_IN_PROVIDERS.filter((p) => methods[p] || security.identities.some((i) => i.provider === p));

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageHeader title="الدخول والأمان" subtitle="كيف تدخل إلى حسابك" />
      {error === 'taken' && <FormError message="هذا الحساب مربوط بحساب آخر في داري" />}

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <h2 className="font-bold text-navy">رقم الموبايل</h2>
          <span dir="ltr" className="ms-auto font-semibold">{localPhone(me.phone)}</span>
          {security.phoneVerified ? <Badge tone="success">مؤكّد</Badge> : <Badge tone="gold">غير مؤكّد</Badge>}
        </div>
        {!security.phoneVerified && (methods.code ? <ConfirmPhone phone={me.phone} /> : <p className="text-sm text-muted">يتأكّد رقمك عندما تربط حساب تلغرام على الرقم نفسه، أو عندما تتصل بدعم داري. لا يمنعك هذا من الطلب.</p>)}
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <h2 className="font-bold text-navy">كلمة السر</h2>
          <span className="ms-auto">{security.hasPassword ? <Badge tone="success">موجودة</Badge> : <Badge>غير موجودة</Badge>}</span>
        </div>
        <SetPasswordForm key={String(security.hasPassword)} change={security.hasPassword} />
      </section>

      {providers.length > 0 && (
        <section className="card divide-y divide-sand/70">
          {providers.map((p) => {
            const linked = security.identities.find((i) => i.provider === p);
            const Icon = p === 'telegram' ? TelegramIcon : GoogleIcon;
            return (
              <div key={p} className="flex flex-wrap items-center gap-3 p-4">
                <Icon className="size-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-navy">{SIGN_IN_PROVIDER_LABEL[p]}</p>
                  <p className="truncate text-sm text-muted">{linked ? `${linked.label ?? 'مربوط'} · ${timeAgo(linked.linkedAt)}` : 'غير مربوط'}</p>
                </div>
                {linked ? <UnlinkButton provider={p} /> : <a href={`/auth/${p}?link=1`} className={buttonClass('secondary', 'sm')}>ربط</a>}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
