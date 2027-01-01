import type { LoginMethods } from '@dari/contracts';
import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/shell';
import { RecoverForm } from '@/components/auth/steps';
import { ButtonLink } from '@/components/ui/button';
import { api } from '@/lib/api';

export const metadata: Metadata = { title: 'نسيت كلمة السر' };

/** Two ways back in: the owner's own phone when codes can be sent, or Dari's support. */
export default async function RecoverPage() {
  const { code, supportPhone } = await api<LoginMethods>('/auth/methods', { authenticated: false });
  return (
    <AuthShell title="نسيت كلمة السر؟" subtitle="نعيدك إلى حسابك بخطوة واحدة">
      {code && (
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-bold text-navy">الأسرع: رمز على {code === 'sms' ? 'هاتفك' : 'واتساب'}</h2>
          <p className="text-sm text-muted">ادخل بالرمز، ثم ضع كلمة سر جديدة من صفحة الدخول والأمان.</p>
          <ButtonLink href="/login?mode=code&next=/account/security" size="lg">ادخل برمز</ButtonLink>
        </section>
      )}
      <section className="card flex flex-col gap-4 p-5">
        <div>
          <h2 className="font-bold text-navy">{code ? 'أو رمز من دعم داري' : 'رمز من دعم داري'}</h2>
          <p className="mt-1 text-sm text-muted">
            اتصل بدعم داري{' '}
            {supportPhone && <a href={`tel:${supportPhone}`} dir="ltr" className="font-semibold text-gold-deep">{supportPhone}</a>}{' '}
            من رقمك نفسه. يتأكّدون أنك صاحب الحساب ويعطونك رمزاً من 8 أحرف، صالحاً نصف ساعة ولمرة واحدة.
          </p>
        </div>
        <RecoverForm />
      </section>
      <ButtonLink href="/login" variant="ghost">عودة إلى الدخول</ButtonLink>
    </AuthShell>
  );
}
