import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Linking: {} }));
vi.mock('../src/lib/web-base', () => ({ webBase: () => 'https://dari.test' }));
const { screenFor, trackUrl } = await import('../src/lib/links');

describe('links written for the website', () => {
  it('open the same screen in the app', () => {
    expect(screenFor('/orders/1')).toBe('/orders/1');
    expect(screenFor('/deliveries/1')).toBe('/deliveries/1');
    expect(screenFor('/delivery?type=document')).toBe('/delivery?type=document');
    expect(screenFor('/account/rewards')).toBe('/rewards');
    expect(screenFor('/account/addresses')).toBe('/addresses');
    expect(screenFor('/courier')).toBe('/courier');
  });
  it('stay on the website when the app has no such screen', () => {
    for (const href of ['/admin/deliveries', '/help', '/deliverance', 'https://else.where/orders', null, undefined, 7]) expect(screenFor(href)).toBeNull();
  });
  it('the tracking page is on the website', () => expect(trackUrl('abc')).toBe('https://dari.test/track/abc'));
});
