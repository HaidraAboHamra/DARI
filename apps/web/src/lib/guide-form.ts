import { GUIDE_FIELDS, type GuideField, type GuideImage, type GuideSource } from '@dari/contracts';

/** The guide's text fields, in the order the editor shows them. */
export const GUIDE_TEXTS = ['summary', 'description', 'history', 'directions', 'bestTime', 'duration', 'siteCondition', 'safety'] as const satisfies readonly GuideField[];

const text = (form: FormData, key: string): string | null => {
  const value = form.get(key);
  // Browsers send line breaks as CRLF.
  return typeof value === 'string' && value.trim() ? value.trim().replaceAll('\r\n', '\n') : null;
};

function list<T>(form: FormData, key: string): T[] {
  try {
    const value: unknown = JSON.parse(text(form, key) ?? '[]');
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

/** The article form as the API takes it. A filled field without its «مؤكَّد» tick stays unconfirmed. */
export function articleBody(form: FormData) {
  const facts = {
    ...(Object.fromEntries(GUIDE_TEXTS.map((f) => [f, text(form, f)])) as Record<(typeof GUIDE_TEXTS)[number], string | null>),
    images: list<GuideImage>(form, 'images'),
    sources: list<GuideSource>(form, 'sources'),
  };
  return {
    ...facts,
    name: text(form, 'name') ?? '',
    editorNote: text(form, 'editorNote'),
    unconfirmed: GUIDE_FIELDS.filter((f) => facts[f]?.length && form.get(`confirmed:${f}`) !== 'on'),
    reviewed: form.get('reviewed') === 'on',
  };
}
