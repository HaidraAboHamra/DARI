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
      { href: '/admin/live', label: 'مركز العمليات', hint: 'الخريطة الحية: السائقون والمشاوير والتوصيلات والتنبيهات', needs: ['orders.view', 'rides.view'] },
      { href: '/admin/orders', label: 'الطلبات', hint: 'كل طلب: مساره، أمواله، إلغاؤه وتعويض العميل', needs: ['orders.view'] },
      { href: '/admin/deliveries', label: 'التوصيل', hint: 'كل توصيلة الآن: إسنادها وتغيير مندوبها وحلّ ما تعذّر', needs: ['orders.view'] },
      { href: '/admin/couriers', label: 'المندوبون', hint: 'الانضمام، النقد الذي معهم، وقواعد التوزيع التلقائي', needs: ['orders.view'] },
      { href: '/admin/rides', label: 'داري GO والسائقون', hint: 'اعتماد السائقين، المشاوير، الطوارئ وتسعير النقل', needs: ['rides.view'] },
      { href: '/admin/merchants', label: 'التجار والاشتراكات', hint: 'التوثيق، طلبات الباقات، الدفعات والظهور المميز', needs: ['businesses.view', 'subscriptions.view', 'businesses.feature'] },
    ],
  },
  {
    label: 'العملاء والدعم',
    areas: [
      { href: '/admin/support', label: 'الدعم والشكاوى', hint: 'التذاكر حسب الأولوية ومهلة الرد، والنزاعات والاسترداد', needs: ['support.view'] },
      { href: '/admin/customers', label: 'العملاء', hint: 'ملف كل شخص: طلباته ومحفظته وأجهزته، والإيقاف', needs: ['users.view'] },
    ],
  },
  {
    label: 'المال والتقارير',
    areas: [
      { href: '/admin/subscriptions', label: 'مركز الاشتراكات', hint: 'MRR والتسرب والتجارب، وأسعار الباقات والخدمات والحزم', needs: ['subscriptions.view'] },
      { href: '/admin/reports', label: 'التقارير والتصدير', hint: 'الطلبات والمشاوير والحركات والتجار إلى Excel', needs: ['reports.view'] },
      { href: '/admin/wallet', label: 'المحافظ والعمولات', hint: 'الشحن، سحب الأرباح، نقاط الشحن والعمولات', needs: ['wallet.view'] },
      { href: '/admin/team', label: 'حسابات الفريق', hint: 'الدخل والمصاريف وتوزيع الأرباح والمهام', needs: ['team.manage', 'finance.view'] },
    ],
  },
  {
    label: 'النمو',
    areas: [
      { href: '/admin/marketing', label: 'العروض والنمو', hint: 'أكواد الخصم، النقاط، داري بلس، الإعلانات والدعوات', needs: ['marketing.manage'] },
      { href: '/admin/insights', label: 'ذكاء المدينة', hint: 'ماذا يبحث الناس ولا يجدون؟', needs: ['insights.view'] },
      { href: '/admin/places', label: 'أماكن الخريطة', hint: 'اقتراحات الناس، وتعديل الأماكن، ومناوبات الصيدليات', needs: ['places.manage'] },
      { href: '/admin/guide', label: 'الدليل السياحي', hint: 'مراجعة صفحات المعالم والمسارات ونشرها', needs: ['content.publish'] },
      { href: '/editor', label: 'الأخبار والمحتوى', hint: 'نشر الأخبار ومراجعة المحتوى', needs: ['content.publish'] },
    ],
  },
  {
    label: 'الإدارة',
    areas: [
      { href: '/admin/staff', label: 'الموظفون والصلاحيات', hint: 'أضف موظفاً وحدد ما يستطيع فعله بالضبط', needs: ['users.roles', 'users.view'] },
      { href: '/admin/settings', label: 'الأسعار والإعدادات', hint: 'تسعير التوصيل والنقل والعمولات وسجل تغييراتها', needs: ['settings.manage'] },
      { href: '/admin/whatsapp', label: 'ربط واتساب', hint: 'الحساب الذي تُرسل منه رموز الدخول (مسح QR)', needs: ['settings.manage'] },
      { href: '/admin/audit', label: 'سجل العمليات', hint: 'من فعل ماذا ومتى', needs: ['audit.view'] },
    ],
  },
];

export function adminAreasFor(can: (p: PlatformPermission) => boolean): AdminAreaGroup[] {
  return ADMIN_AREAS.map((g) => ({ ...g, areas: g.areas.filter((a) => a.needs.some(can)) })).filter((g) => g.areas.length > 0);
}
