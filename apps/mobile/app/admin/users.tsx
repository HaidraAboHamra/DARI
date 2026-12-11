import { type AdminUserRow, PLATFORM_PERMISSION_LABEL, PLATFORM_ROLE_LABEL, PLATFORM_ROLE_PERMISSIONS, PLATFORM_ROLES, type PlatformRole } from '@dari/contracts';
import { timeAgo } from '@dari/contracts/i18n';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Chips, Gate, List, Row, useCan } from '@/components/admin/kit';
import { Badge, Button, Card, Empty, Input, Loading, Screen, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { useApi } from '@/lib/query';
import { colors, fonts, space } from '@/theme';

type Filter = 'all' | 'staff';

/** Find people; admins give and take roles. A role change signs the person out so it applies at once. */
export default function Users() {
  const [filter, setFilter] = useState<Filter>('staff');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const list = useApi<AdminUserRow[]>('/admin/users/search', { q: q || undefined, role: filter === 'staff' ? 'staff' : undefined, limit: 50 });

  return (
    <Gate need="users.view">
      <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
        <Input placeholder="ابحث برقم الموبايل أو الاسم" value={text} onChangeText={setText} keyboardType="default" accessibilityLabel="بحث عن مستخدم" />
        <Chips options={[{ id: 'staff', label: 'فريق داري والمندوبون' }, { id: 'all', label: 'كل المستخدمين' }] as const} value={filter} onChange={setFilter} />
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty title="لا نتائج" />
        ) : (
          <List>
            {list.data.map((u, i) => (
              <View key={u.id}>
                <Row
                  first={i === 0}
                  title={u.name ?? u.phone}
                  subtitle={`${u.phone}${u.businesses ? ` · ${u.businesses} منشأة` : ''} · ${u.lastSeenAt ? `آخر ظهور ${timeAgo(u.lastSeenAt)}` : `انضم ${timeAgo(u.createdAt)}`}`}
                  right={<Badge label={PLATFORM_ROLE_LABEL[u.role]} tone={u.role === 'citizen' ? 'neutral' : u.role === 'admin' ? 'navy' : 'gold'} />}
                  onPress={() => setOpen(open === u.id ? null : u.id)}
                />
                {open === u.id && <RolePanel user={u} onChanged={() => void list.refetch()} />}
              </View>
            ))}
          </List>
        )}
      </Screen>
    </Gate>
  );
}

function RolePanel({ user, onChanged }: { user: AdminUserRow; onChanged: () => void }) {
  const can = useCan();
  const me = useAuth().user;
  const [pick, setPick] = useState<PlatformRole>(user.role);
  if (!can('users.roles')) {
    return (
      <View style={{ padding: space(4), backgroundColor: colors.ivory }}>
        <T variant="muted">تغيير الأدوار للمدير العام فقط.</T>
      </View>
    );
  }
  const perms = PLATFORM_ROLE_PERMISSIONS[pick];
  const save = () =>
    confirmAction('تغيير الدور', `${user.name ?? user.phone} سيصبح «${PLATFORM_ROLE_LABEL[pick]}» وسيُطلب منه تسجيل الدخول من جديد.`, 'تغيير', () =>
      void api
        .request(`/admin/users/${user.id}/role`, { method: 'PATCH', body: { role: pick } })
        .then(() => {
          onChanged();
          Alert.alert('تم', `أصبح ${PLATFORM_ROLE_LABEL[pick]}`);
        })
        .catch((err) => Alert.alert('تعذّر', errorMessage(err))),
    );
  return (
    <View style={{ padding: space(4), gap: space(3), backgroundColor: colors.ivory }}>
      <T variant="small">اختر الدور — تظهر تحته الصلاحيات التي يمنحها بالضبط</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {PLATFORM_ROLES.map((r) => (
          <Pressable
            key={r}
            onPress={() => setPick(r)}
            accessibilityRole="radio"
            accessibilityState={{ selected: r === pick }}
            style={{ paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: r === pick ? colors.navy : colors.sand, backgroundColor: r === pick ? colors.navy : colors.white }}
          >
            <T style={{ fontFamily: fonts.medium, fontSize: 14, color: r === pick ? colors.champagne : colors.ink }}>{PLATFORM_ROLE_LABEL[r]}</T>
          </Pressable>
        ))}
      </View>
      <Card style={{ gap: 6 }}>
        {perms.length === 0 ? (
          <T variant="muted">مستخدم عادي — بلا صلاحيات إدارية.</T>
        ) : (
          perms.map((p) => (
            <View key={p} style={styles.row}>
              <T style={{ color: colors.success, fontFamily: fonts.bold }}>✓</T>
              <T variant="body" style={{ flex: 1 }}>{PLATFORM_PERMISSION_LABEL[p]}</T>
            </View>
          ))
        )}
      </Card>
      {pick !== user.role && (user.id !== me?.id || pick === 'admin') && (
        <Button title={`حفظ: ${PLATFORM_ROLE_LABEL[pick]}`} onPress={save} />
      )}
    </View>
  );
}
