import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { siteOrigin } from '@/lib/share';

/** One person's pages and the staff's: nothing for a search engine. */
const PRIVATE = ['/admin', '/merchant', '/editor', '/api/', '/auth/', '/embed/', '/account', '/login', '/cart', '/orders', '/deliveries', '/rides', '/ride/', '/track/', '/wallet', '/bookings', '/tickets', '/team', '/courier', '/drive', '/search'];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const { origin, protocol } = siteOrigin(h.get('host'), h.get('x-forwarded-proto'));
  // The trial copy runs on plain http with made-up shops.
  if (protocol !== 'https:') return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: PRIVATE }, sitemap: `${origin}/sitemap.xml` };
}
