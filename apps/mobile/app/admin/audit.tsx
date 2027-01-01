import { auditActionLabel, auditSummary, type AuditRow } from '@dari/contracts';
import { localPhone, timeAgo } from '@dari/contracts/i18n';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Gate, List, Row } from '@/components/admin/kit';
import { Button, Empty, Loading, Screen, T } from '@/components/ui';
import { api } from '@/lib/api';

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
                  title={auditActionLabel(a.action)}
                  subtitle={`${a.actor ? (a.actor.name ?? localPhone(a.actor.phone)) : 'النظام'}${a.businessName ? ` · ${a.businessName}` : ''} · ${auditSummary(a) || a.entityType} · ${timeAgo(a.createdAt)}`}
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
