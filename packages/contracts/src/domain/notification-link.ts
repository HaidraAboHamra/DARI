/** The page a notification speaks about, as an address on the website, or null when it is only words. */
export function notificationHref(data: Record<string, unknown> | null | undefined): string | null {
  const { href, orderId } = data ?? {};
  // `//host` would leave the site.
  if (typeof href === 'string' && /^\/(?!\/)/.test(href)) return href;
  return typeof orderId === 'string' ? `/orders/${orderId}` : null;
}
