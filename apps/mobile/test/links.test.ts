import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Linking: {} }));
vi.mock('../src/lib/web-base', () => ({ webBase: () => 'https://dari.test' }));
const { rideUrl, screenFor, trackUrl } = await import('../src/lib/links');

describe('links written for the website', () => {
  it('open the same screen in the app', () => {
    expect(screenFor('/orders/1')).toBe('/orders/1');
    expect(screenFor('/deliveries/1')).toBe('/deliveries/1');
    expect(screenFor('/delivery?type=document')).toBe('/delivery?type=document');
    expect(screenFor('/account/rewards')).toBe('/rewards');
    expect(screenFor('/account/addresses')).toBe('/addresses');
    expect(screenFor('/courier')).toBe('/courier');
    for (const href of ['/go', '/go?again=1', '/drive', '/rides/1']) expect(screenFor(href)).toBe(href);
  });
  it('stay on the website when the app has no such screen', () => {
    for (const href of ['/admin/deliveries', '/ride/abc', '/help', '/deliverance', 'https://else.where/orders', null, undefined, 7]) expect(screenFor(href)).toBeNull();
  });
  it('the tracking pages are on the website', () => {
    expect(trackUrl('abc')).toBe('https://dari.test/track/abc');
    expect(rideUrl('abc')).toBe('https://dari.test/ride/abc');
  });
});
