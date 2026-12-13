import type { PlatformPermission } from '@dari/contracts';

export interface AdminArea {
  href: string;
  label: string;
  /** One line under the title on the hub. */
  hint: string;
  /** Visible to anyone holding at least one of these. */
  needs: PlatformPermission[];
}

export interface AdminAreaGroup {
  label: string;
  areas: AdminArea[];
}

/**
 * Every corner of the admin panel, grouped. The hub and the navigation both read this list, and
 * each staff member sees only the areas their permissions open (the API enforces the same split).
 */
export const ADMIN_AREAS: AdminAreaGroup[] = [
  {
    label: 'العمليات',
    areas: [
      { href: '/admin/merchants', label: 'التجار والاشتراكات', hint: 'التوثيق، طلبات الباقات، الدفعات والظهور المميز', needs: ['businesses.view', 'subscriptions.view', 'businesses.feature'] },
      { href: '/admin/rides', label: 'داري GO', hint: 'السائقون والمشاوير والطوارئ وتسعير النقل', needs: ['rides.view'] },
      { href: '/editor', label: 'الأخبار والمحتوى', hint: 'نشر الأخبار ومراجعة المحتوى', needs: ['content.publish'] },
    ],
  },
  {
    label: 'المال',
    areas: [
      { href: '/admin/wallet', label: 'المحافظ والسحب', hint: 'الشحن، سحب الأرباح، نقاط الشحن والعمولات', needs: ['wallet.view'] },
      { href: '/admin/team', label: 'الحسابات والأرباح', hint: 'الدخل والمصاريف وتوزيع الأرباح والمهام', needs: ['team.manage', 'finance.view'] },
    ],
  },
  {
    label: 'النمو',
    areas: [
      { href: '/admin/marketing', label: 'الإعلانات والدعوات', hint: 'بانرات التطبيق وبرنامج دعوة الأصدقاء', needs: ['marketing.manage'] },
      { href: '/admin/insights', label: 'ذكاء المدينة', hint: 'ماذا يبحث الناس ولا يجدون؟', needs: ['insights.view'] },
    ],
  },
  {
    label: 'الإدارة',
    areas: [
      { href: '/admin/staff', label: 'الموظفون والصلاحيات', hint: 'أضف موظفاً وحدد ما يستطيع فعله بالضبط', needs: ['users.roles', 'users.view'] },
      { href: '/admin/settings', label: 'إعدادات المدينة', hint: 'تسعير التوصيل', needs: ['settings.manage'] },
      { href: '/admin/audit', label: 'سجل العمليات', hint: 'من فعل ماذا ومتى', needs: ['audit.view'] },
    ],
  },
];

export function adminAreasFor(can: (p: PlatformPermission) => boolean): AdminAreaGroup[] {
  return ADMIN_AREAS.map((g) => ({ ...g, areas: g.areas.filter((a) => a.needs.some(can)) })).filter((g) => g.areas.length > 0);
}
