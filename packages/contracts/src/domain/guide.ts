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
