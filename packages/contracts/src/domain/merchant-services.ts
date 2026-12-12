import type { PlanId } from '../enums';

/**
 * Paid merchant services (blueprint §17: Merchant SaaS, Provider SaaS, CRM, Advertising,
 * ticketing). A business gets a service either from its plan or as a monthly add-on that a
 * Dari staff member activates after payment. Prices are suggestions in SYP; staff enter the
 * amount actually paid.
 */
export const MERCHANT_SERVICES = [
  'coupons',
  'crm',
  'catalog_import',
  'broadcasts',
  'smart_insights',
  'ticketing',
  'featured',
  // Merchant ERP (docs/MERCHANT_ERP.md)
  'ledger',
  'inventory',
  'pos',
  'accounting',
  // Venue plans (seating.ts)
  'seating',
  'guest_seating',
  // Restaurant pack (dining.ts)
  'dine_in',
] as const;
export type MerchantService = (typeof MERCHANT_SERVICES)[number];

export const MERCHANT_AUDIENCES = ['food', 'shops', 'providers', 'events', 'property'] as const;
export type MerchantAudience = (typeof MERCHANT_AUDIENCES)[number];

export const MERCHANT_AUDIENCE_LABEL: Record<MerchantAudience, string> = {
  food: 'المطاعم والمقاهي',
  shops: 'المتاجر والسوبرماركت',
  providers: 'مزودو الخدمات والعيادات',
  events: 'متعهدو الحفلات والفعاليات',
  property: 'مكاتب العقارات',
};

export interface MerchantServiceInfo {
  readonly id: MerchantService;
  readonly nameAr: string;
  readonly description: string;
  readonly audiences: readonly MerchantAudience[];
  /** Suggested monthly add-on price in SYP. */
  readonly addonMonthlyPrice: number;
}

const ALL: readonly MerchantAudience[] = MERCHANT_AUDIENCES;

export const MERCHANT_SERVICE_INFO: Readonly<Record<MerchantService, MerchantServiceInfo>> = {
  coupons: { id: 'coupons', nameAr: 'الكوبونات والعروض', description: 'أكواد خصم وعروض محدودة المدة تظهر لزبائنك في التطبيق.', audiences: ['food', 'shops', 'providers', 'events'], addonMonthlyPrice: 25_000 },
  crm: { id: 'crm', nameAr: 'قاعدة الزبائن والشرائح', description: 'زبائنك ومشترياتهم وشرائحهم: الأوفياء، الجدد، المعرّضون للخسارة.', audiences: ALL, addonMonthlyPrice: 30_000 },
  catalog_import: { id: 'catalog_import', nameAr: 'استيراد المنتجات من Excel', description: 'رفع قائمة المنتجات أو المنيو دفعة واحدة بدل إدخالها يدوياً.', audiences: ['food', 'shops'], addonMonthlyPrice: 20_000 },
  broadcasts: { id: 'broadcasts', nameAr: 'رسائل للزبائن (Customer Connect)', description: 'إشعارات وعروض لمتابعيك الذين وافقوا على الاستلام، دون كشف أرقامهم.', audiences: ALL, addonMonthlyPrice: 50_000 },
  smart_insights: { id: 'smart_insights', nameAr: 'التحليلات الذكية والفرص', description: 'ماذا يبحث الناس في سلمية ولا يجدونه، وأفضل أوقات البيع، وتوصيات عملية.', audiences: ALL, addonMonthlyPrice: 40_000 },
  ticketing: { id: 'ticketing', nameAr: 'بيع التذاكر وبوابة QR', description: 'تذاكر مدفوعة للحفلات والرحلات مع مسح QR عند الدخول.', audiences: ['events', 'food'], addonMonthlyPrice: 60_000 },
  featured: { id: 'featured', nameAr: 'ظهور مميز (إعلان)', description: 'نشاطك في أعلى نتائج البحث والصفحة الرئيسية بشارة «مميز».', audiences: ALL, addonMonthlyPrice: 50_000 },
  ledger: { id: 'ledger', nameAr: 'دفتر الديون والزبائن والموردين', description: 'من عليه ومن له بالليرة والدولار، سندات القبض والدفع والمصاريف، كشوف الحساب والتذكير.', audiences: ['food', 'shops', 'providers'], addonMonthlyPrice: 25_000 },
  inventory: { id: 'inventory', nameAr: 'إدارة المخزون والمشتريات', description: 'الأصناف والباركود والمستودعات، فواتير الشراء من الموردين، الجرد، الصلاحية والوصفات.', audiences: ['food', 'shops'], addonMonthlyPrice: 60_000 },
  pos: { id: 'pos', nameAr: 'نقطة البيع (كاشير يعمل دون إنترنت)', description: 'بيع سريع في المحل بالباركود، بالليرة والدولار والآجل، ورديات وطباعة فواتير — يعمل عند انقطاع النت.', audiences: ['food', 'shops'], addonMonthlyPrice: 75_000 },
  seating: { id: 'seating', nameAr: 'مخطط الصالة وحجز المقاعد', description: 'ارسم صالتك أو باصك: طاولات وصفوف ومناطق بأسعار، والزبون يختار طاولته أو كرسيه عند شراء التذكرة.', audiences: ['events'], addonMonthlyPrice: 50_000 },
  guest_seating: { id: 'guest_seating', nameAr: 'توزيع الضيوف على الطاولات', description: 'قائمة المدعوين في الأعراس والمناسبات: ضع كل ضيف على كرسيه أو طاولته، واطبع المخطط للاستقبال.', audiences: ['events'], addonMonthlyPrice: 30_000 },
  dine_in: { id: 'dine_in', nameAr: 'خدمة الصالة والمطبخ', description: 'طاولات المطعم على مخطط، النادل يأخذ الطلب من هاتفه، شاشة مطبخ لكل محطة، QR على الطاولة للطلب، والحساب يُسدَّد عبر الكاشير.', audiences: ['food'], addonMonthlyPrice: 60_000 },
  accounting: { id: 'accounting', nameAr: 'المحاسبة الكاملة', description: 'دليل حسابات وقيود مزدوجة تلقائية، إقفال الفترات، ميزان المراجعة وقائمة الدخل والميزانية.', audiences: ['food', 'shops', 'providers'], addonMonthlyPrice: 75_000 },
};

/** Services each plan includes. `featured` is always an add-on (it is advertising, not tooling). */
export const PLAN_SERVICES: Readonly<Record<PlanId, readonly MerchantService[]>> = {
  free: [],
  starter: ['coupons', 'crm', 'catalog_import'],
  business: ['coupons', 'crm', 'catalog_import', 'broadcasts', 'smart_insights', 'ticketing', 'ledger', 'inventory'],
  pro: ['coupons', 'crm', 'catalog_import', 'broadcasts', 'smart_insights', 'ticketing', 'ledger', 'inventory', 'pos', 'accounting', 'seating', 'guest_seating', 'dine_in'],
};

export function planIncludes(plan: PlanId, service: MerchantService): boolean {
  return PLAN_SERVICES[plan].includes(service);
}

/** The cheapest plan that includes a service, or null when it is add-on only. */
export function cheapestPlanWith(service: MerchantService): PlanId | null {
  return (['starter', 'business', 'pro'] as const).find((p) => planIncludes(p, service)) ?? null;
}
