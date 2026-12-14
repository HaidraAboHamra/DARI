/** Support desk: tickets opened by customers, drivers and merchants, answered by staff. */
export const SUPPORT_CATEGORIES = ['order', 'ride', 'payment', 'refund', 'lost_item', 'safety', 'merchant', 'driver', 'account', 'other'] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const SUPPORT_CATEGORY_LABEL: Record<SupportCategory, string> = {
  order: 'مشكلة في طلب',
  ride: 'مشكلة في مشوار',
  payment: 'دفع ومحفظة',
  refund: 'طلب استرداد',
  lost_item: 'غرض مفقود',
  safety: 'سلامة وأمان',
  merchant: 'شكوى على متجر',
  driver: 'شكوى على سائق أو مندوب',
  account: 'الحساب والدخول',
  other: 'أخرى',
};

export const SUPPORT_PRIORITIES = ['urgent', 'high', 'normal', 'low'] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export const SUPPORT_PRIORITY_LABEL: Record<SupportPriority, string> = { urgent: 'عاجل', high: 'مرتفع', normal: 'عادي', low: 'منخفض' };

export const SUPPORT_STATUSES = ['open', 'waiting', 'resolved', 'closed'] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export const SUPPORT_STATUS_LABEL: Record<SupportStatus, string> = {
  open: 'مفتوحة',
  waiting: 'بانتظار رد العميل',
  resolved: 'محلولة',
  closed: 'مغلقة',
};
export const SUPPORT_OPEN_STATUSES: readonly SupportStatus[] = ['open', 'waiting'];

/** How long staff have to resolve a ticket, by priority (the SLA clock). */
export const SUPPORT_SLA_HOURS: Record<SupportPriority, number> = { urgent: 1, high: 4, normal: 24, low: 72 };

/** The priority a new ticket starts with: safety is always urgent, money issues are high. */
export function defaultSupportPriority(category: SupportCategory): SupportPriority {
  if (category === 'safety') return 'urgent';
  if (category === 'payment' || category === 'refund') return 'high';
  return 'normal';
}

/** Things staff can attach a private note to. */
export const STAFF_NOTE_ENTITIES = ['order', 'user', 'business', 'ride'] as const;
export type StaffNoteEntity = (typeof STAFF_NOTE_ENTITIES)[number];
