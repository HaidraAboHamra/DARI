import type { PlatformRole } from '../enums';

/**
 * Platform (Dari staff) permissions. Every admin route asks for one permission, never a role,
 * so rights can be split precisely between staff. `admin` holds all of them; it is the only
 * role that can change other people's roles.
 */
export const PLATFORM_PERMISSIONS = [
  'dashboard.view',
  'reports.view',
  'insights.view',
  'orders.view',
  'orders.manage',
  'customers.manage',
  'support.view',
  'support.manage',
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
  'marketing.manage',
  'team.manage',
  'users.view',
  'users.roles',
  'content.publish',
  'content.moderate',
  'places.manage',
  'delivery.work',
  'settings.manage',
  'audit.view',
] as const;
export type PlatformPermission = (typeof PLATFORM_PERMISSIONS)[number];

export const PLATFORM_PERMISSION_LABEL: Record<PlatformPermission, string> = {
  'dashboard.view': 'لوحة المؤشرات',
  'reports.view': 'التقارير التنفيذية والتصدير',
  'orders.view': 'متابعة الطلبات والعمليات الحية',
  'orders.manage': 'إلغاء الطلبات وتعويض العملاء وإعادة إسناد المندوب',
  'customers.manage': 'إيقاف الحسابات وإعادة تفعيلها',
  'support.view': 'عرض تذاكر الدعم والشكاوى',
  'support.manage': 'الرد على التذاكر وإسنادها وإغلاقها',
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
  'rides.manage': 'اعتماد السائقين وتسعير المشاوير والسفر',
  'marketing.manage': 'الإعلانات والبانرات والإحالات',
  'team.manage': 'إدارة الفريق والمهام',
  'users.view': 'البحث عن المستخدمين',
  'users.roles': 'إضافة الموظفين وتحديد صلاحياتهم',
  'content.publish': 'نشر الأخبار وصفحات الدليل السياحي',
  'content.moderate': 'مراجعة المحتوى المخالف',
  'places.manage': 'أماكن الخريطة: الاقتراحات والتعديل ومناوبات الصيدليات',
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
  ops: [...STAFF_BASE, 'reports.view', 'orders.view', 'orders.manage', 'support.view', 'insights.view', 'businesses.view', 'businesses.review', 'subscriptions.view', 'team.manage', 'users.view', 'settings.manage', 'rides.view', 'rides.manage'],
  /** Sales / merchant success: sells and activates plans and services, featured placement. */
  sales: [...STAFF_BASE, 'insights.view', 'businesses.view', 'businesses.feature', 'subscriptions.view', 'subscriptions.manage', 'marketing.manage'],
  /** Finance: the books. Records payments (which activates subscriptions), expenses, month close, payouts. */
  finance: [...STAFF_BASE, 'reports.view', 'orders.view', 'subscriptions.view', 'subscriptions.manage', 'finance.view', 'finance.manage', 'wallet.view', 'wallet.manage'],
  /** Support: answers tickets and looks people, orders and rides up to help them. */
  support: [...STAFF_BASE, 'businesses.view', 'users.view', 'wallet.view', 'rides.view', 'orders.view', 'support.view', 'support.manage'],
  /** Moderator: keeps the directory and listings clean. */
  moderator: [...STAFF_BASE, 'businesses.view', 'businesses.review', 'content.moderate', 'places.manage'],
  editor: [...STAFF_BASE, 'content.publish', 'content.moderate', 'places.manage'],
  /** Custom employee: holds only the permissions ticked for them (users.permissions). */
  staff: STAFF_BASE,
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
  staff: 'صلاحيات مخصصة',
};

/** What a partner starts with: how Dari is doing, without customers' details and without changing anything. */
export const PARTNER_PERMISSIONS = ['dashboard.view', 'reports.view', 'insights.view', 'businesses.view', 'subscriptions.view', 'finance.view'] as const satisfies readonly PlatformPermission[];

export const STAFF_ROLES = ['admin', 'ops', 'sales', 'finance', 'support', 'moderator', 'editor', 'staff'] as const satisfies readonly PlatformRole[];

/** Areas of the admin panel, used to group permissions when building an employee's access. */
export const PLATFORM_PERMISSION_GROUPS: readonly { id: string; label: string; permissions: readonly PlatformPermission[] }[] = [
  { id: 'general', label: 'عام', permissions: ['dashboard.view', 'reports.view', 'insights.view', 'audit.view'] },
  { id: 'orders', label: 'الطلبات والعمليات', permissions: ['orders.view', 'orders.manage'] },
  { id: 'support', label: 'الدعم والشكاوى', permissions: ['support.view', 'support.manage'] },
  { id: 'merchants', label: 'التجار والمنشآت', permissions: ['businesses.view', 'businesses.review', 'businesses.feature'] },
  { id: 'subscriptions', label: 'الاشتراكات والخدمات', permissions: ['subscriptions.view', 'subscriptions.manage'] },
  { id: 'money', label: 'المال والمحافظ', permissions: ['wallet.view', 'wallet.manage', 'finance.view', 'finance.manage'] },
  { id: 'rides', label: 'النقل والمشاوير', permissions: ['rides.view', 'rides.manage', 'delivery.work'] },
  { id: 'marketing', label: 'التسويق', permissions: ['marketing.manage'] },
  { id: 'content', label: 'المحتوى', permissions: ['content.publish', 'content.moderate', 'places.manage'] },
  { id: 'people', label: 'الناس والفريق', permissions: ['users.view', 'customers.manage', 'users.roles', 'team.manage'] },
  { id: 'settings', label: 'الإعدادات', permissions: ['settings.manage'] },
];

/** Who is asking: a role, plus the extra permissions granted to that one person (if any). */
export interface PermissionSubject {
  role: PlatformRole;
  permissions?: readonly string[] | null | undefined;
}

type Subject = PlatformRole | PermissionSubject | null | undefined;

/**
 * Effective permissions: the role's preset plus any permissions granted to the person.
 * `admin` always holds everything. A `staff` employee holds exactly what was ticked for them.
 */
export function platformPermissionsOf(subject: Subject): PlatformPermission[] {
  if (!subject) return [];
  const { role, permissions } = typeof subject === 'string' ? { role: subject, permissions: undefined } : subject;
  if (role === 'admin') return [...PLATFORM_PERMISSIONS];
  const set = new Set<PlatformPermission>(PLATFORM_ROLE_PERMISSIONS[role] ?? []);
  for (const p of permissions ?? []) if ((PLATFORM_PERMISSIONS as readonly string[]).includes(p)) set.add(p as PlatformPermission);
  if (set.size && !set.has('dashboard.view') && [...set].some((p) => p !== 'delivery.work')) set.add('dashboard.view');
  return PLATFORM_PERMISSIONS.filter((p) => set.has(p));
}

export function hasPlatformPermission(subject: Subject, permission: PlatformPermission): boolean {
  if (!subject) return false;
  if (typeof subject === 'string') return subject === 'admin' || PLATFORM_ROLE_PERMISSIONS[subject].includes(permission);
  return platformPermissionsOf(subject).includes(permission);
}

/** Names, phones and addresses in figures and reports: only for those who may open an order or a customer's file anyway. */
export const seesPeople = (subject: Subject): boolean => hasPlatformPermission(subject, 'users.view') || hasPlatformPermission(subject, 'orders.view');

/** Roles whose preset includes a permission (people may also hold it through personal grants). */
export function rolesWithPermission(permission: PlatformPermission): PlatformRole[] {
  return (Object.keys(PLATFORM_ROLE_PERMISSIONS) as PlatformRole[]).filter((r) => PLATFORM_ROLE_PERMISSIONS[r].includes(permission));
}

export function isStaff(subject: Subject): boolean {
  return hasPlatformPermission(subject, 'dashboard.view');
}
