import type { PlatformRole } from '../enums';

/**
 * Platform (Dari staff) permissions. Every admin route asks for one permission, never a role,
 * so rights can be split precisely between staff. `admin` holds all of them; it is the only
 * role that can change other people's roles.
 */
export const PLATFORM_PERMISSIONS = [
  'dashboard.view',
  'insights.view',
  'businesses.view',
  'businesses.review',
  'businesses.feature',
  'subscriptions.view',
  'subscriptions.manage',
  'finance.view',
  'finance.manage',
  'wallet.view',
  'wallet.manage',
  'rides.view',
  'rides.manage',
  'team.manage',
  'users.view',
  'users.roles',
  'content.publish',
  'content.moderate',
  'delivery.work',
  'settings.manage',
  'audit.view',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

export const PLATFORM_PERMISSION_LABEL: Record<PlatformPermission, string> = {
  'dashboard.view': 'لوحة المؤشرات',
  'insights.view': 'تحليلات المدينة والطلب',
  'businesses.view': 'عرض المنشآت',
  'businesses.review': 'قبول المنشآت وإيقافها',
  'businesses.feature': 'تمييز المنشآت والإعلانات',
  'subscriptions.view': 'عرض الاشتراكات والدفعات',
  'subscriptions.manage': 'تفعيل الاشتراكات والخدمات',
  'finance.view': 'عرض الحسابات والإيرادات',
  'finance.manage': 'المصاريف وإغلاق الشهر والصرف',
  'wallet.view': 'عرض محافظ داري وطلبات الشحن',
  'wallet.manage': 'اعتماد الشحن ونقاط الشحن والتسويات',
  'rides.view': 'متابعة المشاوير والسائقين وبلاغات الطوارئ',
  'rides.manage': 'اعتماد السائقين وتسعير المشاوير',
  'team.manage': 'إدارة الفريق والمهام',
  'users.view': 'البحث عن المستخدمين',
  'users.roles': 'تغيير أدوار المستخدمين',
  'content.publish': 'نشر الأخبار',
  'content.moderate': 'مراجعة المحتوى المخالف',
  'delivery.work': 'تنفيذ التوصيل',
  'settings.manage': 'إعدادات المدينة والتوصيل',
  'audit.view': 'سجل العمليات',
};

const STAFF_BASE: readonly PlatformPermission[] = ['dashboard.view'];

export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermission[]> = {
  citizen: [],
  courier: ['delivery.work'],
  admin: PLATFORM_PERMISSIONS,
  /** Operations: merchants on the ground, delivery settings, the team's daily work. */
  ops: [...STAFF_BASE, 'insights.view', 'businesses.view', 'businesses.review', 'subscriptions.view', 'team.manage', 'users.view', 'settings.manage', 'rides.view', 'rides.manage'],
  /** Sales / merchant success: sells and activates plans and services, featured placement. */
  sales: [...STAFF_BASE, 'insights.view', 'businesses.view', 'businesses.feature', 'subscriptions.view', 'subscriptions.manage'],
  /** Finance: the books. Records payments (which activates subscriptions), expenses, month close, payouts. */
  finance: [...STAFF_BASE, 'subscriptions.view', 'subscriptions.manage', 'finance.view', 'finance.manage', 'wallet.view', 'wallet.manage'],
  /** Support: looks people and businesses up to help them; changes nothing. */
  support: [...STAFF_BASE, 'businesses.view', 'users.view', 'wallet.view', 'rides.view'],
  /** Moderator: keeps the directory and listings clean. */
  moderator: [...STAFF_BASE, 'businesses.view', 'businesses.review', 'content.moderate'],
  editor: [...STAFF_BASE, 'content.publish', 'content.moderate'],
};

export const PLATFORM_ROLE_LABEL: Record<PlatformRole, string> = {
  citizen: 'مستخدم',
  courier: 'مندوب توصيل',
  editor: 'محرر أخبار',
  admin: 'مدير عام',
  ops: 'مدير عمليات',
  sales: 'مبيعات ونجاح التجار',
  finance: 'مالية',
  support: 'دعم العملاء',
  moderator: 'مشرف محتوى',
};

export const STAFF_ROLES = ['admin', 'ops', 'sales', 'finance', 'support', 'moderator', 'editor'] as const satisfies readonly PlatformRole[];

export function hasPlatformPermission(role: PlatformRole | null | undefined, permission: PlatformPermission): boolean {
  return !!role && PLATFORM_ROLE_PERMISSIONS[role].includes(permission);
}

export function platformPermissionsOf(role: PlatformRole | null | undefined): PlatformPermission[] {
  return role ? [...PLATFORM_ROLE_PERMISSIONS[role]] : [];
}

export function isStaff(role: PlatformRole | null | undefined): boolean {
  return hasPlatformPermission(role, 'dashboard.view');
}
