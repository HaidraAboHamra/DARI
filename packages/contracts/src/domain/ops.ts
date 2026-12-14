import type { Vertical } from '../enums';

/** Order groups the operations desk filters by. */
export const ADMIN_ORDER_FILTERS = ['active', 'pending', 'in_progress', 'completed', 'cancelled', 'delayed', 'all'] as const;
export type AdminOrderFilter = (typeof ADMIN_ORDER_FILTERS)[number];
export const ADMIN_ORDER_FILTER_LABEL: Record<AdminOrderFilter, string> = {
  active: 'الجارية',
  pending: 'بانتظار المتجر',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتملة',
  cancelled: 'ملغاة ومرفوضة',
  delayed: 'متأخرة',
  all: 'الكل',
};

/** Thresholds the live desk uses to flag trouble. */
export const OPS_THRESHOLDS = {
  /** A merchant that has not accepted after this long. */
  pendingMinutes: 10,
  /** An order still not delivered after this long. */
  delayedMinutes: 60,
  /** A driver whose last ping is older than this is not shown on the map. */
  driverStaleMinutes: 15,
} as const;

/** Preset ranges for the executive dashboard. */
export const OVERVIEW_RANGES = ['today', '7d', '30d', '90d', '365d'] as const;
export type OverviewRange = (typeof OVERVIEW_RANGES)[number];
export const OVERVIEW_RANGE_LABEL: Record<OverviewRange, string> = { today: 'اليوم', '7d': '7 أيام', '30d': '30 يوماً', '90d': '3 أشهر', '365d': 'سنة' };

export const REPORT_EXPORTS = ['orders', 'rides', 'transactions', 'merchants', 'customers'] as const;
export type ReportExport = (typeof REPORT_EXPORTS)[number];
export const REPORT_EXPORT_LABEL: Record<ReportExport, string> = {
  orders: 'الطلبات',
  rides: 'المشاوير',
  transactions: 'حركات المحافظ',
  merchants: 'أداء التجار',
  customers: 'العملاء',
};

export const VERTICAL_LABEL: Record<Vertical, string> = {
  food: 'مطاعم',
  shopping: 'تسوق',
  services: 'خدمات',
  health: 'صحة',
  appointments: 'مواعيد',
  jobs: 'وظائف',
  news: 'أخبار',
  events: 'فعاليات',
  property: 'عقارات',
  trips: 'رحلات',
  stays: 'إقامة',
};
