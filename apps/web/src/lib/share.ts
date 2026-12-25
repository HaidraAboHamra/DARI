import type { Metadata } from 'next';

/** Shown under a link in WhatsApp when the page has no photo of its own. */
export const SHARE_IMAGE = { url: '/share.png', width: 1200, height: 630, alt: 'داري — سلمية بين إيديك' };
export const SHARE_SITE = { siteName: 'داري', locale: 'ar_SY' };

/** Title, description and picture of a page, for the tab and for the link preview alike. */
export function shareMeta(page: { title: string; description: string; image?: { url: string; alt: string } | null; type?: 'website' | 'article' }): Metadata {
  const { title, description, image, type = 'website' } = page;
  return {
    title,
    description,
    openGraph: { ...SHARE_SITE, type, title, description, images: [image ? { url: image.url, alt: image.alt } : SHARE_IMAGE] },
    twitter: { card: 'summary_large_image' },
  };
}

/** The public address the visitor used. Link previews need absolute image URLs. */
export function siteOrigin(host: string | null, proto: string | null): URL {
  try {
    return new URL(`${proto === 'https' ? 'https' : 'http'}://${host ?? 'localhost:3000'}`);
  } catch {
    return new URL('http://localhost:3000');
  }
}
