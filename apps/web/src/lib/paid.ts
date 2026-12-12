import { ApiError } from './api';

/** Resolves to null when the business has not subscribed to the service the endpoint needs. */
export function paidOrNull<T>(request: Promise<T>): Promise<T | null> {
  return request.catch((err: unknown) => {
    if (err instanceof ApiError && err.code === 'PLAN_FEATURE') return null;
    throw err;
  });
}
