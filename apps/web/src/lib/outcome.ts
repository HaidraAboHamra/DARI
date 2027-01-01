import { toActionError } from './action-result';

/** What a server action called from a screen returns: the new state of things, or why it did not work. */
export type Outcome<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

export async function attempt<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { data: await work() };
  } catch (err) {
    const { error, fieldErrors } = toActionError(err);
    return { error: Object.values(fieldErrors ?? {})[0] ?? error ?? 'تعذّر التنفيذ' };
  }
}
