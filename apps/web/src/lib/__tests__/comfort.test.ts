import { describe, expect, it } from 'vitest';
import { DEFAULT_COMFORT, parseComfort } from '../comfort';

describe('parseComfort', () => {
  it('keeps a valid choice', () => expect(parseComfort('{"theme":"dark","text":"large"}')).toEqual({ theme: 'dark', text: 'large' }));
  it.each([null, '', '{broken', 'null', '[]', '{"theme":"pink","text":9}'])('falls back on %s', (stored) => expect(parseComfort(stored)).toEqual(DEFAULT_COMFORT));
});
