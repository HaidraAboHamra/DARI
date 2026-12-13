import { NextResponse } from 'next/server';
import { config } from '@/lib/config';

/** Counts a banner click, then sends the visitor on (only to our own pages or a web address). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const to = new URL(request.url).searchParams.get('to') ?? '/';
  const safe = (to.startsWith('/') && !to.startsWith('//')) || /^https?:\/\//.test(to) ? to : '/';
  if (/^[0-9a-f-]{36}$/i.test(id)) await fetch(`${config.apiUrl}/promos/${id}/click`, { method: 'POST' }).catch(() => undefined);
  return NextResponse.redirect(new URL(safe, request.url));
}
