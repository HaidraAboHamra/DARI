import { describe, expect, it } from 'vitest';
import { notificationHref } from '../src';

describe('what a notification opens', () => {
  it('its own page, or its order', () => {
    expect(notificationHref({ href: '/deliveries/1', orderId: '2' })).toBe('/deliveries/1');
    expect(notificationHref({ orderId: '2' })).toBe('/orders/2');
  });
  it('nothing when it only tells, and never another site', () => {
    for (const data of [null, undefined, {}, { href: 'https://else.where' }, { href: '//else.where' }, { href: 5 }]) expect(notificationHref(data as never)).toBeNull();
  });
});
