'use server';

import type { AdminGuideArticle, GuideRoute } from '@dari/contracts';
import { revalidatePath } from 'next/cache';
import { type ActionState, str, toActionError } from '@/lib/action-result';
import { api } from '@/lib/api';
import { articleBody } from '@/lib/guide-form';

const path = (kind: 'articles' | 'routes', slug: string) => `/admin/guide/${kind}/${encodeURIComponent(slug)}`;

function refresh() {
  revalidatePath('/guide', 'layout');
  revalidatePath('/admin/guide', 'layout');
}

export async function saveGuideArticle(slug: string, _: ActionState, form: FormData): Promise<ActionState> {
  try {
    await api<AdminGuideArticle>(path('articles', slug), { method: 'PUT', body: articleBody(form) });
    refresh();
    return { ok: true, message: 'حُفظت الصفحة' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function saveGuideRoute(slug: string, _: ActionState, form: FormData): Promise<ActionState> {
  const text = (key: string) => str(form, key) ?? null;
  try {
    await api<GuideRoute>(path('routes', slug), { method: 'PUT', body: { title: str(form, 'title') ?? '', summary: text('summary'), description: text('description'), duration: text('duration') } });
    refresh();
    return { ok: true, message: 'حُفظ المسار' };
  } catch (err) {
    return toActionError(err);
  }
}

export async function publishGuide(kind: 'articles' | 'routes', slug: string, _: ActionState, form: FormData): Promise<ActionState> {
  const published = str(form, 'published') === 'yes';
  try {
    await api(`${path(kind, slug)}/publish`, { method: 'POST', body: { published } });
    refresh();
    return { ok: true, message: published ? 'نُشرت، ويراها الناس الآن' : 'أُخفيت عن الناس' };
  } catch (err) {
    return toActionError(err);
  }
}
