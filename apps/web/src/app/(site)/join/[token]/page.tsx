import { type InviteView, isStaff, type UserProfile } from '@dari/contracts';
import type { Metadata } from 'next';
import { logout } from '@/actions/auth';
import { AcceptForm, JoinForm } from '@/components/auth/join-forms';
import { AuthShell } from '@/components/auth/shell';
import { ButtonLink } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { apiOrNull } from '@/lib/api';
import { localPhone } from '@/lib/format';
import { currentUser } from '@/lib/session';

export const metadata: Metadata = { title: 'دعوة إلى فريق داري', robots: { index: false }, referrer: 'no-referrer' };

/** One person's way into the staff area, from the link an admin sent them. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, user] = await Promise.all([
    apiOrNull<InviteView>(`/auth/invites/${encodeURIComponent(token)}`, { authenticated: false }),
    currentUser().then((signedIn) => (signedIn ? apiOrNull<UserProfile>('/me') : null)),
  ]);

  if (!invite) {
    return (
      <AuthShell title="الرابط لم يعد صالحاً" subtitle="كل رابط لشخص واحد ولمرة واحدة">
        <p className="card p-5 leading-7">إن انضممت من قبل فادخل برقمك وكلمة سرك. وإن انتهت مدة الرابط فاطلب رابطاً جديداً ممن دعاك.</p>
        <ButtonLink href="/login?next=/admin" size="lg">ادخل</ButtonLink>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={`أهلاً ${invite.name}`} subtitle="أنت مدعوّ إلى فريق داري">
      {!user ? (
        <section className="card p-5"><JoinForm token={token} /></section>
      ) : (
        <section className="card flex flex-col gap-4 p-5">
          <p className="leading-7">
            أنت داخل الآن بحساب {user.name ?? 'بلا اسم'} (<span dir="ltr">{localPhone(user.phone)}</span>).
            {isStaff(user) && ' هذا الحساب من الفريق أصلاً، والدعوة لشخص آخر: اخرج منه ليفتحها صاحبها.'}
          </p>
          {!isStaff(user) && <AcceptForm token={token} />}
          <form action={logout}><SubmitButton variant="ghost" pendingText="…">اخرج من هذا الحساب</SubmitButton></form>
        </section>
      )}
    </AuthShell>
  );
}
