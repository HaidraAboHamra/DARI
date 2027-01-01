'use client';

import { type LoginMethods, PASSWORD_MIN, SIGN_IN_PROVIDER_LABEL, type SignInProvider } from '@dari/contracts';
import Link from 'next/link';
import { type ReactNode, useActionState, useState } from 'react';
import { login, register, requestOtp, verifyOtp } from '@/actions/auth';
import { Button, buttonClass } from '@/components/ui/button';
import { ChatIcon, GoogleIcon, TelegramIcon } from '@/components/ui/icons';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { CodeField, PasswordField, PhoneField } from './fields';
import { localPhone } from '@/lib/format';

export type SignInMode = 'login' | 'register' | 'code';
const CODE_LABEL = { whatsapp: 'ادخل برمز على واتساب', sms: 'ادخل برمز برسالة قصيرة', test: 'ادخل برمز (نسخة تجريبية)' } as const;
const PROVIDER_ICON: Record<SignInProvider, typeof TelegramIcon> = { telegram: TelegramIcon, google: GoogleIcon };

/** One card, every way in that works right now. */
export function SignIn({ next, methods, start, error }: { next: string; methods: LoginMethods; start: SignInMode; error: string | null }) {
  const [mode, setMode] = useState<SignInMode>(start === 'code' && !methods.code ? 'login' : start);
  const providers = (['telegram', 'google'] as const).filter((p) => methods[p]);
  const other = mode === 'code' ? null : methods.code;

  return (
    <div className="flex flex-col gap-5">
      {mode !== 'code' && (
        <div role="tablist" aria-label="طريقة الدخول" className="grid grid-cols-2 gap-1 rounded-full bg-sand/60 p-1">
          <Tab active={mode === 'login'} onClick={() => setMode('login')}>دخول</Tab>
          <Tab active={mode === 'register'} onClick={() => setMode('register')}>حساب جديد</Tab>
        </div>
      )}
      <FormError message={error} />
      {mode === 'login' && <LoginForm next={next} />}
      {mode === 'register' && <RegisterForm next={next} />}
      {mode === 'code' && <CodeForm next={next} channel={methods.code!} onBack={() => setMode('login')} />}

      {(providers.length > 0 || other) && (
        <>
          <p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-sand after:h-px after:flex-1 after:bg-sand">أو</p>
          <div className="flex flex-col gap-2">
            {providers.map((p) => {
              const Icon = PROVIDER_ICON[p];
              return (
                <a key={p} href={`/auth/${p}?next=${encodeURIComponent(next)}`} className={buttonClass('secondary', 'lg', 'w-full')}>
                  <Icon className="size-6" /> الدخول عبر {SIGN_IN_PROVIDER_LABEL[p]}
                </a>
              );
            })}
            {other && (
              <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setMode('code')}>
                <ChatIcon className="size-6 text-success" /> {CODE_LABEL[other]}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick} className={`h-11 rounded-full font-semibold transition ${active ? 'bg-white text-navy shadow-sm' : 'text-muted'}`}>
      {children}
    </button>
  );
}

function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <PhoneField autoComplete="username" defaultValue={state.phone} error={state.fieldErrors?.phone} />
      <PasswordField autoComplete="current-password" error={state.fieldErrors?.password} />
      <FormError message={pending ? null : state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الدخول…">دخول</SubmitButton>
      <Link href="/login/recover" className="inline-flex min-h-11 items-center self-center text-sm font-semibold text-gold-deep">نسيت كلمة السر؟</Link>
    </form>
  );
}

function RegisterForm({ next }: { next: string }) {
  const [state, action] = useActionState(register, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label="الاسم" error={state.fieldErrors?.name}>
        <Input name="name" autoComplete="name" required minLength={2} maxLength={80} defaultValue={state.name} />
      </Field>
      <PhoneField autoComplete="username" defaultValue={state.phone} error={state.fieldErrors?.phone} hint="يتصل بك المندوب على هذا الرقم" />
      <PasswordField autoComplete="new-password" minLength={PASSWORD_MIN} error={state.fieldErrors?.password} hint={`${PASSWORD_MIN} أحرف أو أرقام على الأقل`} />
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ فتح الحساب…">افتح حسابي</SubmitButton>
    </form>
  );
}

function CodeForm({ next, channel, onBack }: { next: string; channel: NonNullable<LoginMethods['code']>; onBack: () => void }) {
  const [sent, send] = useActionState(requestOtp, {});
  const [verified, verify] = useActionState(verifyOtp, {});
  const where = { whatsapp: 'على واتساب', sms: 'برسالة قصيرة', test: '(نسخة تجريبية: لا تُرسل رسالة)' }[channel];
  return (
    <>
      {sent.ok ? (
        <form action={verify} className="flex flex-col gap-4">
          <input type="hidden" name="phone" value={sent.phone} />
          <input type="hidden" name="next" value={next} />
          <p className="text-sm text-muted">
            أرسلنا رمزاً {where} إلى <span dir="ltr" className="font-semibold text-navy">{sent.phone && localPhone(sent.phone)}</span>
          </p>
          <CodeField error={verified.fieldErrors?.code} autoFocus />
          <FormError message={verified.error} />
          <SubmitButton size="lg" pendingText="جارٍ التحقق…">دخول</SubmitButton>
        </form>
      ) : (
        <form action={send} className="flex flex-col gap-4">
          <PhoneField defaultValue={sent.phone} error={sent.fieldErrors?.phone} hint={`يصلك رمز من 6 أرقام ${where}`} />
          <FormError message={sent.error} />
          <SubmitButton size="lg" pendingText="جارٍ الإرسال…">أرسل الرمز</SubmitButton>
        </form>
      )}
      <Button type="button" variant="ghost" onClick={onBack}>ادخل بكلمة السر</Button>
    </>
  );
}
