import {
  type AdminUserRow,
  PLATFORM_PERMISSION_GROUPS,
  PLATFORM_PERMISSION_LABEL,
  PLATFORM_PERMISSIONS,
  PLATFORM_ROLE_LABEL,
  PLATFORM_ROLE_PERMISSIONS,
  type PlatformPermission,
  platformPermissionsOf,
  type PlatformRole,
  STAFF_ROLES,
} from '@dari/contracts';
import { localPhone, timeAgo } from '@dari/contracts/i18n';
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

/** Find people and set each employee's access precisely. A change signs the person out so it applies at once. */
export default function Users() {
  const [filter, setFilter] = useState<Filter>('staff');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const list = useApi<AdminUserRow[]>('/admin/users/search', { q: q || undefined, role: filter === 'staff' ? 'team' : undefined, limit: 50 });

  return (
    <Gate need="users.view">
      <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
        <AddStaff onAdded={(phone) => { setFilter('staff'); setText(phone); void list.refetch(); }} />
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
                  title={u.name ?? localPhone(u.phone)}
                  subtitle={`${localPhone(u.phone)}${u.businesses ? ` · ${u.businesses} منشأة` : ''} · ${u.lastSeenAt ? `آخر ظهور ${timeAgo(u.lastSeenAt)}` : `انضم ${timeAgo(u.createdAt)}`}`}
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

/** Template role + individually ticked permissions, area by area (custom employees hold only the ticks). */
function RolePanel({ user, onChanged }: { user: AdminUserRow; onChanged: () => void }) {
  const can = useCan();
  const me = useAuth().user;
  const [pick, setPick] = useState<PlatformRole>(user.role);
  const [extra, setExtra] = useState<Set<string>>(new Set(user.permissions));
  if (!can('users.roles')) {
    return (
      <View style={{ padding: space(4), backgroundColor: colors.ivory }}>
        <T variant="muted">تعديل الصلاحيات لمن يملك صلاحية «إضافة الموظفين».</T>
      </View>
    );
  }
  if (user.id === me?.id) {
    return (
      <View style={{ padding: space(4), backgroundColor: colors.ivory }}>
        <T variant="muted">لا يمكنك تعديل صلاحياتك بنفسك.</T>
      </View>
    );
  }
  const mine = platformPermissionsOf(me);
  const preset = new Set<string>(pick === 'admin' ? PLATFORM_PERMISSIONS : PLATFORM_ROLE_PERMISSIONS[pick]);
  const grantable = (p: PlatformPermission) => mine.includes(p) && (me?.role === 'admin' || p !== 'users.roles');
  const toggle = (p: string) =>
    setExtra((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  const permissions = [...extra].filter((p) => !preset.has(p));
  const changed = pick !== user.role || permissions.sort().join() !== [...user.permissions].sort().join();
  const save = () =>
    confirmAction('حفظ الصلاحيات', `سيُطلب من ${user.name ?? localPhone(user.phone)} تسجيل الدخول من جديد لتُطبّق صلاحياته.`, 'حفظ', () =>
      void api
        .request(`/admin/users/${user.id}/access`, { method: 'PATCH', body: { role: pick, permissions: pick === 'admin' || pick === 'citizen' ? [] : permissions } })
        .then(() => {
          onChanged();
          Alert.alert('تم', 'حُفظت الصلاحيات');
        })
        .catch((err) => Alert.alert('تعذّر', errorMessage(err))),
    );
  return (
    <View style={{ padding: space(4), gap: space(3), backgroundColor: colors.ivory }}>
      <T variant="small">القالب: «موظف بصلاحيات مخصصة» يملك فقط ما تعلّمه أدناه</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ROLE_CHOICES.map((r) => (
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
      {pick === 'admin' ? (
        <T variant="muted">كل الصلاحيات، بما فيها إضافة الموظفين.</T>
      ) : pick === 'citizen' ? (
        <T variant="muted">مستخدم عادي: تُزال كل صلاحياته الإدارية.</T>
      ) : (
        PLATFORM_PERMISSION_GROUPS.map((g) => (
          <Card key={g.id} style={{ gap: 2 }}>
            <T variant="small" style={{ fontFamily: fonts.bold }}>{g.label}</T>
            {g.permissions.map((p) => {
              const fixed = preset.has(p);
              const on = fixed || extra.has(p);
              const locked = fixed || !grantable(p);
              return (
                <Pressable
                  key={p}
                  disabled={locked}
                  onPress={() => toggle(p)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: locked }}
                  style={[styles.row, { gap: 10, minHeight: 44, opacity: !fixed && locked ? 0.4 : 1 }]}
                >
                  <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? colors.gold : colors.sand, backgroundColor: on ? (fixed ? colors.champagne : colors.gold) : colors.white, alignItems: 'center', justifyContent: 'center' }}>
                    {on && <T style={{ color: colors.navy, fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 }}>✓</T>}
                  </View>
                  <T variant="body" style={{ flex: 1 }}>{PLATFORM_PERMISSION_LABEL[p]}</T>
                </Pressable>
              );
            })}
          </Card>
        ))
      )}
      {changed && <Button title="حفظ الصلاحيات" onPress={save} />}
    </View>
  );
}

const ROLE_CHOICES: PlatformRole[] = ['staff', ...STAFF_ROLES.filter((r) => r !== 'staff'), 'courier', 'citizen'];

/** Add an employee by phone (account created if needed) as a custom employee; then tick their permissions below. */
function AddStaff({ onAdded }: { onAdded: (phone: string) => void }) {
  const can = useCan();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  if (!can('users.roles')) return null;
  const add = async () => {
    setBusy(true);
    try {
      await api.post('/admin/staff', { phone: phone.trim(), name: name.trim() || undefined, role: 'staff', permissions: [] });
      onAdded(phone.trim());
      setPhone('');
      setName('');
      Alert.alert('أُضيف الموظف', 'افتحه من القائمة وعلّم صلاحياته.');
    } catch (err) {
      Alert.alert('تعذّر', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 8 }}>
      <T variant="label">إضافة موظف</T>
      <Input placeholder="رقم الموبايل 09…" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Input placeholder="الاسم (اختياري)" value={name} onChangeText={setName} />
      <Button title="إضافة" loading={busy} disabled={phone.trim().length < 9} onPress={() => void add()} />
    </Card>
  );
}
