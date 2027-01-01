import { idSchema } from '@dari/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestKey } from '../request-key';

describe('requestKey', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('makes a valid id on pages without randomUUID (plain http)', () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
    const keys = Array.from({ length: 50 }, requestKey);
    expect(keys.every((k) => idSchema.safeParse(k).success)).toBe(true);
    expect(new Set(keys).size).toBe(50);
  });
});
