import { QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', () => ({ api: {}, ApiError: class ApiError extends Error {} }));
const { queryClient, setApi } = await import('../src/lib/query');

const PATH = '/deliveries/1';
const key = [PATH, undefined];

describe('setApi', () => {
  it('keeps what an action answered when nothing is on its way', async () => {
    await setApi(PATH, { rating: 4 });
    expect(queryClient.getQueryData(key)).toEqual({ rating: 4 });
  });

  it('never lets an answer asked before the action cover the one after it', async () => {
    let old!: (answer: object) => void;
    const answers: Promise<object>[] = [new Promise((resolve) => (old = resolve)), Promise.resolve({ rating: 5, asked: 'after' })];
    const ask = vi.fn(() => answers.shift()!);
    queryClient.setQueryData(key, { rating: null });
    const stop = new QueryObserver(queryClient, { queryKey: key, queryFn: ask, staleTime: 0 }).subscribe(() => undefined);
    expect(ask).toHaveBeenCalledTimes(1);

    await setApi(PATH, { rating: 5 });
    expect(queryClient.getQueryData(key)).toMatchObject({ rating: 5 });
    old({ rating: null });
    await vi.waitFor(() => expect(queryClient.getQueryData(key)).toEqual({ rating: 5, asked: 'after' }));
    expect(ask).toHaveBeenCalledTimes(2);
    stop();
  });
});
