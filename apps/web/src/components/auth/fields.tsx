'use client';

import { type ComponentProps, useState } from 'react';
import { Field, Input } from '@/components/ui/primitives';

/** Numbers and passwords read left to right inside the Arabic page. */
export function PhoneField({ error, hint, ...props }: ComponentProps<'input'> & { error?: string; hint?: string }) {
  return (
    <Field label="رقم الموبايل" error={error} hint={hint}>
      <Input name="phone" type="tel" inputMode="tel" dir="ltr" placeholder="09xx xxx xxx" autoComplete="tel" required {...props} />
    </Field>
  );
}

export function PasswordField({ label = 'كلمة السر', error, hint, ...props }: ComponentProps<'input'> & { label?: string; error?: string; hint?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} error={error} hint={hint}>
      <span className="relative block">
        <Input name="password" dir="ltr" required maxLength={128} {...props} type={shown ? 'text' : 'password'} className="pr-20" />
        <button type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} className="absolute inset-y-0 right-1 rounded-2xl px-3 text-sm font-semibold text-gold-deep">
          {shown ? 'إخفاء' : 'إظهار'}
        </button>
      </span>
    </Field>
  );
}

export function CodeField({ error, ...props }: ComponentProps<'input'> & { error?: string }) {
  return (
    <Field label="الرمز" error={error}>
      <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} dir="ltr" required {...props} className="text-center text-2xl tracking-[0.5em]" />
    </Field>
  );
}
