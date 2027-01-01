import { type GuideIndex, VERTICALS } from '@dari/contracts';
import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { siteOrigin } from '@/lib/share';

const HOUR = 3600;
const PAGES = ['', '/delivery', '/go', '/explore', ...VERTICALS.map((v) => `/explore/${v}`), '/city-map', '/guide', '/news', '/events', '/jobs', '/property', '/services', '/help', '/privacy', '/terms'];

/** What a visitor may find through a search engine: the sections, the shops and the guide. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const h = await headers();
  const { origin } = siteOrigin(h.get('host'), h.get('x-forwarded-proto'));
  const ask = <T,>(path: string) => api<T>(path, { query: { city: config.city }, revalidate: HOUR, authenticated: false }).catch(() => null);
  const [shops, guide] = await Promise.all([ask<{ slug: string }[]>('/businesses/map'), ask<GuideIndex>('/guide')]);
  const own = [...(shops ?? []).map((b) => `/b/${encodeURIComponent(b.slug)}`), ...(guide?.articles ?? []).map((a) => `/guide/${encodeURIComponent(a.slug)}`), ...(guide?.routes ?? []).map((r) => `/guide/routes/${encodeURIComponent(r.slug)}`)];
  return [...PAGES, ...own].map((path) => ({ url: origin + path }));
}
