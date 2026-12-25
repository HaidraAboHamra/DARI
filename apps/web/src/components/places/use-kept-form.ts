'use client';

import { type FormEvent, startTransition, useActionState } from 'react';
import type { ActionState } from '@/lib/action-result';

/**
 * A server action that keeps what the person typed: with `<form action>` React empties the
 * fields after every answer, a refused one included.
 */
export function useKeptForm(action: (state: ActionState, form: FormData) => Promise<ActionState>) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const button = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, button);
    startTransition(() => run(data));
  };
  return { state, pending, onSubmit };
}
