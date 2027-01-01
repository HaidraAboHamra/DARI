import { SIGN_IN_PROVIDER_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/shell';
import { CompleteForm } from '@/components/auth/steps';
import { pendingSignIn } from '@/lib/pending-sign-in';

export const metadata: Metadata = { title: 'رقم هاتفك' };

/** After the first sign-in with a provider that shares no phone number. */
export default async function PhonePage() {
  const pending = await pendingSignIn();
  if (!pending) redirect('/login?error=expired');
  return (
    <AuthShell title="خطوة أخيرة" subtitle={`دخلت عبر ${SIGN_IN_PROVIDER_LABEL[pending.provider]}. نحتاج رقمك مرة واحدة فقط`}>
      <div className="card p-5 sm:p-6">
        <CompleteForm name={pending.name} />
      </div>
    </AuthShell>
  );
}
