import type { PlatformRole } from '../enums';
import { money } from '../i18n/format';
import { PLATFORM_PERMISSION_LABEL, PLATFORM_ROLE_LABEL, type PlatformPermission } from './platform-permissions';

/** Arabic names of audited actions, shared by the web and app audit logs. */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'user.role': 'تغيير دور مستخدم',
  'user.suspended': 'إيقاف حساب',
  'user.reactivated': 'إعادة تفعيل حساب',
  'user.sessions_revoked': 'تسجيل خروج من كل الأجهزة',
  'user.password': 'تغيير كلمة السر',
  'user.password_recovered': 'استعادة حساب برمز من الدعم',
  'user.recovery_code': 'إصدار رمز استعادة لعميل',
  'user.phone_confirmed': 'تأكيد رقم عميل',
  'settings.changed': 'تغيير أسعار أو إعدادات',
  'order.cancelled_by_staff': 'إلغاء طلب من الإدارة',
  'order.reassigned': 'إعادة إسناد توصيل',
  'order.compensated': 'تعويض عميل عن طلب',
  'courier.approved': 'اعتماد مندوب',
  'courier.rejected': 'رفض طلب مندوب',
  'courier.suspended': 'إيقاف مندوب',
  'courier.pending': 'إعادة طلب مندوب للمراجعة',
  'courier.updated': 'تعديل إعدادات مندوب',
  'courier.cash_received': 'استلام نقد من مندوب',
  'delivery.dropped': 'اعتذار مندوب عن توصيلة',
  'delivery.cancelled': 'إلغاء توصيلة من الإدارة',
  'delivery.resolved': 'قرار في توصيلة متعذّرة',
  'delivery.confirmed': 'تأكيد تسليم من الإدارة',
  'support.updated': 'تحديث تذكرة دعم',
  'user.access': 'تعديل صلاحيات موظف',
  'staff.invited': 'دعوة إلى الفريق برابط',
  'staff.invite_cancelled': 'إلغاء دعوة إلى الفريق',
  'staff.joined': 'انضمام إلى الفريق برابط',
  'user.deleted': 'حذف حساب',
  'plan.payment': 'تفعيل باقة بعد دفعة',
  'addon.payment': 'تفعيل خدمة إضافية',
  'bundle.payment': 'تفعيل حزمة خدمات',
  'service.trial_started': 'بدء تجربة مجانية لخدمة',
  'subscription.declined': 'رفض طلب اشتراك',
  'service.switch': 'تشغيل أو إيقاف خدمة',
  'business.featured': 'تمييز منشأة',
  'listing.featured': 'تمييز عقار',
  'business.status': 'تغيير حالة منشأة',
  'business.create': 'إنشاء منشأة',
  'business.update': 'تعديل بيانات منشأة',
  'member.upsert': 'إضافة موظف لمنشأة',
  'member.remove': 'إزالة موظف من منشأة',
  'article.status': 'نشر أو سحب خبر',
  'place.created': 'إضافة مكان للخريطة',
  'place.updated': 'تعديل مكان على الخريطة',
  'place.removed': 'حذف مكان من الخريطة',
  'suggestion.approved': 'قبول اقتراح على الخريطة',
  'suggestion.rejected': 'رفض اقتراح على الخريطة',
  'duty.saved': 'تعديل مناوبات الصيدليات',
  'guide.updated': 'تعديل صفحة في الدليل',
  'guide.status': 'نشر أو سحب صفحة من الدليل',
  'event.seating': 'تعديل مخطط مقاعد',
  'ledger.delete': 'حذف حركة مالية',
  'team.payout': 'صرف دفعة لعضو فريق',
  'team.period.close': 'إغلاق شهر مالي',
  'team.shares': 'تعديل نسب الأقسام',
  'team.department.create': 'إنشاء قسم',
  'team.department.update': 'تعديل قسم',
  'team.member.add': 'إضافة عضو فريق',
  'team.member.update': 'تعديل عضو فريق',
  'team.task.create': 'إدخال مهمة',
  'team.task.update': 'مراجعة مهمة',
  'team.task.delete': 'حذف مهمة',
  'team.demo.clear': 'حذف بيانات التجربة',
  'wallet.adjusted': 'تسوية رصيد محفظة',
  'wallet.cash_in': 'شحن نقدي',
  'wallet.point.saved': 'حفظ نقطة شحن',
  'wallet.point.disabled': 'إيقاف نقطة شحن',
  'wallet.topup.approved': 'اعتماد شحن محفظة',
  'wallet.topup.rejected': 'رفض شحن محفظة',
  'wallet.withdrawal.paid': 'دفع طلب سحب',
  'wallet.withdrawal.rejected': 'رفض طلب سحب',
  'commission.unpaid': 'عمولة لم تُحصّل',
  'coupon.created': 'إنشاء كود خصم لكل المدينة',
  'coupon.switched': 'تشغيل أو إيقاف كود خصم',
  'ride.cancelled': 'إلغاء مشوار من الإدارة',
  'ride.driver_dropped': 'انسحاب سائق من مشوار',
  'ride.sos': 'بلاغ طوارئ',
  'driver.approved': 'اعتماد سائق',
  'driver.suspended': 'إيقاف سائق',
  'driver.rejected': 'رفض طلب سائق',
  'promo.created': 'إنشاء إعلان',
  'promo.updated': 'تعديل إعلان',
  'promo.deleted': 'حذف إعلان',
  'erp.journal.create': 'قيد يومية',
  'erp.journal.reverse': 'عكس قيد',
  'erp.party.remind': 'تذكير بدين',
  'erp.period.lock': 'قفل فترة محاسبية',
  'erp.voucher.void': 'إلغاء سند',
  'inventory.purchase.void': 'إلغاء فاتورة شراء',
  'pos.sale.void': 'إلغاء فاتورة بيع',
};

export const auditActionLabel = (action: string): string => AUDIT_ACTION_LABEL[action] ?? action;

const roleName = (r: unknown) => (typeof r === 'string' && r in PLATFORM_ROLE_LABEL ? PLATFORM_ROLE_LABEL[r as PlatformRole] : String(r ?? ''));

/** A short line of what changed (roles, permissions, amounts). */
export function auditSummary(a: { action: string; entityType: string; changes: Record<string, unknown> | null }): string {
  const c = a.changes ?? {};
  if (a.action === 'user.access') {
    const to = (c.to ?? {}) as { role?: string; permissions?: string[] };
    const extra = (to.permissions ?? []).map((p) => PLATFORM_PERMISSION_LABEL[p as PlatformPermission] ?? p);
    return `${roleName(to.role)}${extra.length ? ` + ${extra.join('، ')}` : ''}`;
  }
  if (a.action === 'settings.changed') return SETTING_LABEL[String(c.key)] ?? String(c.key ?? '');
  if (a.action === 'user.role') return `${roleName(c.from)} ← ${roleName(c.to ?? c.role)}`;
  if (typeof c.reason === 'string') return c.reason;
  if (typeof c.amount === 'number') return money(c.amount);
  if (typeof c.title === 'string') return c.title;
  return '';
}

/** What a settings change touched (the before/after values are kept in the audit row). */
export const SETTING_LABEL: Record<string, string> = {
  'delivery-pricing': 'تسعير التوصيل',
  delivery: 'توزيع التوصيلات على المندوبين',
  'billing-catalog': 'أسعار الباقات والخدمات والحزم',
  rides: 'أسعار المشاوير وباقات السائقين',
  commissions: 'العمولات',
  wallet: 'قنوات الشحن والمحفظة',
  withdrawals: 'حدود سحب الأرباح',
  referrals: 'مكافآت الدعوات',
};
