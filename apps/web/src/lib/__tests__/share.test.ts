import { describe, expect, it } from 'vitest';
import { shareMeta, siteOrigin } from '../share';

describe('link previews', () => {
  it('uses the page photo, or the Dari picture', () => {
    const og = (image: { url: string; alt: string } | null) => shareMeta({ title: 'قلعة', description: 'وصف', image }).openGraph;
    expect(og({ url: '/a.jpg', alt: 'x' })).toMatchObject({ title: 'قلعة', description: 'وصف', images: [{ url: '/a.jpg' }] });
    expect(og(null)).toMatchObject({ images: [{ url: '/share.png' }] });
  });
  it('builds the address the visitor used, whatever the header holds', () => {
    expect(siteOrigin('dari.example', 'https').origin).toBe('https://dari.example');
    expect(siteOrigin('10.0.0.1:81', null).origin).toBe('http://10.0.0.1:81');
    expect(siteOrigin('bad host/ü?', 'https').protocol).toMatch(/^http/);
  });
});
