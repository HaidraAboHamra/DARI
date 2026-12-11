import { monthOf, monthStart } from '@dari/contracts';
import { eq } from 'drizzle-orm';
import type { Database } from '../database.module';
import * as s from '../schema';

const VERSION = 'team-v1';

/** Every demo task / ledger row is recorded by this account, so «مسح البيانات التجريبية» can find them. */
export const TEAM_DEMO_RECORDER = { phone: '+963900000099', name: 'بيانات تجريبية' };

export const TEAM_DEMO_DEPARTMENTS = ['التقنية', 'التسويق والمبيعات', 'العمليات والتوصيل', 'خدمة العملاء والمحتوى'];

export const TEAM_DEMO_MEMBERS = [
  { phone: '+963900000020', name: 'رامي حداد', department: 0, isHead: true },
  { phone: '+963900000021', name: 'لينا عيسى', department: 0, isHead: false },
  { phone: '+963900000022', name: 'سامي الخطيب', department: 1, isHead: true },
  { phone: '+963900000023', name: 'نور الأحمد', department: 1, isHead: false },
  { phone: '+963900000024', name: 'خالد درويش', department: 2, isHead: true },
  { phone: '+963900000025', name: 'ريم الحسن', department: 3, isHead: true },
  { phone: '+963900000026', name: 'مايا سليمان', department: 3, isHead: false },
];

const TASKS: [member: number, title: string, points: number, status: 'approved' | 'proposed', day: number][] = [
  [0, 'تصميم قاعدة بيانات الطلبات', 5, 'approved', 2],
  [1, 'شاشة السلة والدفع في التطبيق', 5, 'approved', 3],
  [1, 'إصلاح مشكلة الإشعارات', 1, 'approved', 5],
  [1, 'تحسين سرعة تحميل الصور', 3, 'proposed', 6],
  [2, 'التعاقد مع 4 مطاعم جديدة', 5, 'approved', 2],
  [3, 'حملة إعلانية على فيسبوك', 3, 'approved', 4],
  [3, 'تصوير منيو مطعم الشام', 1, 'proposed', 6],
  [4, 'تنظيم مناوبات المندوبين', 3, 'approved', 3],
  [5, 'الرد على شكاوى الأسبوع', 1, 'approved', 2],
  [6, 'كتابة 5 أخبار محلية', 3, 'approved', 4],
];

const ENTRIES: { kind: 'income' | 'expense'; category: string; amount: number; day: number; method: 'cash' | 'transfer' | 'mobile_wallet'; counterparty: string }[] = [
  { kind: 'income', category: 'subscriptions', amount: 450_000, day: 1, method: 'cash', counterparty: 'مطعم الشام' },
  { kind: 'income', category: 'subscriptions', amount: 450_000, day: 2, method: 'mobile_wallet', counterparty: 'برغر هاوس' },
  { kind: 'income', category: 'ads', amount: 300_000, day: 3, method: 'cash', counterparty: 'صيدلية الشفاء' },
  { kind: 'income', category: 'delivery', amount: 220_000, day: 5, method: 'cash', counterparty: 'عمولات المندوبين' },
  { kind: 'expense', category: 'servers', amount: 150_000, day: 1, method: 'transfer', counterparty: 'استضافة السيرفر' },
  { kind: 'expense', category: 'marketing', amount: 120_000, day: 4, method: 'cash', counterparty: 'طباعة بروشورات' },
];

/**
 * Demo upgrade «team v1»: four departments at 25 %, a small team and this month's tasks and
 * money, so the profit-sharing screens have something to show. Nothing is closed, and all of
 * it can be wiped from the admin page («مسح البيانات التجريبية»). Runs once; not in tests.
 */
export async function applyTeamDemo(db: Database): Promise<boolean> {
  const [done] = await db.select().from(s.seedVersions).where(eq(s.seedVersions.name, VERSION));
  if (done) return false;
  const [existing] = await db.select({ id: s.teamDepartments.id }).from(s.teamDepartments).limit(1);
  await db.transaction(async (tx) => {
    // A team someone already set up is never touched.
    if (!existing) {
      const [recorder] = await tx.insert(s.users).values(TEAM_DEMO_RECORDER).onConflictDoUpdate({ target: s.users.phone, set: { name: TEAM_DEMO_RECORDER.name } }).returning();
      const deps = await tx
        .insert(s.teamDepartments)
        .values(TEAM_DEMO_DEPARTMENTS.map((name, i) => ({ name, shareBps: 2500, sortOrder: i })))
        .returning();
      const people: { user: typeof s.users.$inferSelect; department: typeof s.teamDepartments.$inferSelect }[] = [];
      for (const m of TEAM_DEMO_MEMBERS) {
        const [u] = await tx.insert(s.users).values({ phone: m.phone, name: m.name }).onConflictDoUpdate({ target: s.users.phone, set: { name: m.name } }).returning();
        await tx.insert(s.teamMembers).values({ userId: u!.id, departmentId: deps[m.department]!.id, isHead: m.isHead });
        people.push({ user: u!, department: deps[m.department]! });
      }
      const month = monthOf(new Date());
      // Early in a month, keep the demo dates inside it (never in the future).
      const today = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus', day: '2-digit' }).format(new Date()));
      const date = (day: number) => `${month}-${String(Math.min(day, today)).padStart(2, '0')}`;
      await tx.insert(s.teamTasks).values(
        TASKS.map(([member, title, points, status, day]) => ({
          departmentId: people[member]!.department.id,
          assigneeId: people[member]!.user.id,
          title,
          points,
          status,
          doneOn: date(day),
          period: monthStart(month),
          createdById: recorder!.id,
          ...(status === 'approved' && { reviewedById: recorder!.id, reviewedAt: new Date() }),
        })),
      );
      await tx.insert(s.ledgerEntries).values(
        ENTRIES.map((e) => ({ ...e, occurredOn: date(e.day), period: monthStart(month), note: 'بيانات تجريبية', recordedById: recorder!.id })),
      );
    }
    await tx.insert(s.seedVersions).values({ name: VERSION });
  });
  return true;
}
