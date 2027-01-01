import type { LoginMethods } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/shell';
import { SignIn, type SignInMode } from '@/components/auth/sign-in';
import { api } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';

export const metadata: Metadata = { title: 'تسجيل الدخول' };

const ERRORS: Record<string, string> = {
  provider: 'تعذّر الدخول بهذه الطريقة الآن. جرّب من جديد، أو ادخل بكلمة السر',
  expired: 'انتهت مهلة الدخول، جرّب من جديد',
  cancelled: 'لم يكتمل الدخول، جرّب من جديد أو ادخل بكلمة السر',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; mode?: string }> }) {
  const { next, error, mode } = await searchParams;
  const methods = await api<LoginMethods>('/auth/methods', { authenticated: false });
  const start: SignInMode = mode === 'register' || mode === 'code' ? mode : 'login';
  return (
    <AuthShell title="أهلاً بك في داري" subtitle="سلمية بين إيديك">
      <div className="card p-5 sm:p-6">
        <SignIn key={start} next={safeNext(next)} methods={methods} start={start} error={error ? (ERRORS[error] ?? null) : null} />
      </div>
      <p className="text-center text-xs leading-6 text-muted">
        بالدخول أنت توافق على{' '}
        <Link href="/terms" className="underline">شروط الاستخدام</Link> و<Link href="/privacy" className="underline">سياسة الخصوصية</Link>.
      </p>
    </AuthShell>
  );
}
