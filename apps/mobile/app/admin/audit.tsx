import type { AuditRow } from '@dari/contracts';
import { timeAgo } from '@dari/contracts/i18n';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Gate, List, Row } from '@/components/admin/kit';
import { Button, Empty, Loading, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';

const ACTION_LABEL: Record<string, string> = {
  'user.role': 'تغيير دور مستخدم',
  'plan.payment': 'تفعيل باقة بعد دفعة',
  'addon.payment': 'تفعيل خدمة إضافية',
  'subscription.declined': 'رفض طلب اشتراك',
  'business.featured': 'تمييز منشأة',
  'listing.featured': 'تمييز عقار',
  'business.status': 'تغيير حالة منشأة',
  'business.create': 'إنشاء منشأة',
  'business.update': 'تعديل بيانات منشأة',
  'member.upsert': 'إضافة موظف لمنشأة',
  'member.remove': 'إزالة موظف من منشأة',
  'article.status': 'نشر أو سحب خبر',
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
};

const describe = (a: AuditRow) => {
  const c = a.changes ?? {};
  if (a.action === 'user.role') return `${String(c.from ?? '')} ← ${String(c.to ?? c.role ?? '')}`;
  if (typeof c.amount === 'number') return `${c.amount.toLocaleString('ar-SY')} ل.س`;
  return a.entityType;
};

/** Who did what, newest first (admins only). */
export default function Audit() {
  const q = useInfiniteQuery({
    queryKey: ['/admin/audit'],
    queryFn: ({ pageParam }) => api.get<AuditRow[]>('/admin/audit', { before: pageParam, limit: 40 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.length === 40 ? last[last.length - 1]!.id : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <Gate need="audit.view">
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        {q.isLoading ? (
          <Loading />
        ) : !rows.length ? (
          <Empty title="لا عمليات مسجلة بعد" />
        ) : (
          <>
            <T variant="small">كل عملية حساسة (أدوار، دفعات، تفعيل، تمييز) تُسجَّل هنا ولا تُحذف.</T>
            <List>
              {rows.map((a, i) => (
                <Row
                  key={a.id}
                  first={i === 0}
                  title={ACTION_LABEL[a.action] ?? a.action}
                  subtitle={`${a.actor ? (a.actor.name ?? a.actor.phone) : 'النظام'}${a.businessName ? ` · ${a.businessName}` : ''} · ${describe(a)} · ${timeAgo(a.createdAt)}`}
                />
              ))}
            </List>
            {q.hasNextPage && <Button variant="secondary" title="المزيد" loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} />}
          </>
        )}
      </Screen>
    </Gate>
  );
}
