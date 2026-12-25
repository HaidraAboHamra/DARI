import type { GuideFacts, GuideField } from '../types-guide';

export const GUIDE_FIELD_LABEL: Record<GuideField, string> = {
  summary: 'نبذة',
  description: 'الوصف',
  history: 'التاريخ',
  images: 'الصور',
  directions: 'طريقة الوصول',
  bestTime: 'أفضل وقت للزيارة',
  duration: 'مدة الزيارة',
  siteCondition: 'حالة الموقع',
  safety: 'تنبيهات السلامة',
  sources: 'المصادر',
};
export const GUIDE_FIELDS = Object.keys(GUIDE_FIELD_LABEL) as GuideField[];

/** «يحتاج مراجعة»: every field that is empty, or filled but marked as not confirmed. */
export function guideFieldsToReview(facts: GuideFacts, unconfirmed: readonly GuideField[]): GuideField[] {
  return GUIDE_FIELDS.filter((f) => {
    const value = facts[f];
    return unconfirmed.includes(f) || (Array.isArray(value) ? value.length === 0 : !value?.trim());
  });
}

/** Why a page may not be published yet. Unknown facts may stay empty; unconfirmed ones may not go out. */
export function guidePublishBlockers(facts: GuideFacts, unconfirmed: readonly GuideField[]): string[] {
  const missing = (['summary', 'description', 'sources'] as const).filter((f) => !facts[f]?.length);
  const open = GUIDE_FIELDS.filter((f) => unconfirmed.includes(f) && facts[f]?.length);
  return [
    ...missing.map((f) => `«${GUIDE_FIELD_LABEL[f]}» فارغ`),
    ...open.map((f) => `«${GUIDE_FIELD_LABEL[f]}» لم يُؤكَّد بعد`),
  ];
}
