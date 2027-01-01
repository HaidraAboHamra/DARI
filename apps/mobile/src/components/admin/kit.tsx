import { hasPlatformPermission, parseLira, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod, type PlatformPermission } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type IconName } from '@/components/icons';
import { Chip, Empty, Input, styles, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { colors, fonts, radius, space } from '@/theme';

/** The signed-in staff member's permission check (UI only; the API enforces the same matrix). */
export function useCan() {
  const { user } = useAuth();
  return (p: PlatformPermission) => hasPlatformPermission(user, p);
}

/** Renders children only with the permission; otherwise a calm "not for your role" state. */
export function Gate({ need, children }: { need: PlatformPermission; children: ReactNode }) {
  const can = useCan();
  if (can(need)) return <>{children}</>;
  return <Empty title="هذا القسم ليس ضمن صلاحياتك" hint="اطلب من المدير العام تعديل دورك إن كنت تحتاجه." />;
}

export function Kpi({ label, value, hint, tone = 'light', onPress }: { label: string; value: string; hint?: string; tone?: 'light' | 'night' | 'alert'; onPress?: () => void }) {
  const night = tone === 'night';
  const alert = tone === 'alert';
  const body = (
    <View
      style={{
        flex: 1,
        minWidth: '46%',
        padding: space(4),
        borderRadius: radius.tile,
        backgroundColor: night ? colors.navySoft : alert ? '#FBF1DA' : colors.white,
        borderWidth: 1,
        borderColor: night ? '#EBD5961F' : alert ? colors.gold : colors.sand,
        gap: 2,
      }}
    >
      <T variant="small" style={{ color: night ? '#EBD596B3' : colors.muted }}>{label}</T>
      <T style={{ fontFamily: fonts.bold, fontSize: 22, lineHeight: 32, color: night ? colors.champagne : colors.navy }}>{value}</T>
      {hint ? <T variant="small" style={{ color: night ? '#F6F0E099' : colors.muted }}>{hint}</T> : null}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minWidth: '46%', opacity: pressed ? 0.85 : 1 })}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>{children}</View>;
}

/** 14 bars; the last one (today) in gold. */
export function Sparkbars({ values, labels }: { values: number[]; labels?: [string, string] }) {
  const max = Math.max(1, ...values);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 64 }} accessibilityLabel={`آخر ${values.length} يوماً: ${values.join('، ')}`}>
        {values.map((v, i) => (
          <View key={i} style={{ flex: 1, height: Math.max(3, (v / max) * 64), borderRadius: 4, backgroundColor: i === values.length - 1 ? colors.gold : '#EBD59659' }} />
        ))}
      </View>
      {labels && (
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T variant="small" style={{ color: '#F6F0E099' }}>{labels[0]}</T>
          <T variant="small" style={{ color: '#F6F0E099' }}>{labels[1]}</T>
        </View>
      )}
    </View>
  );
}

export function ModuleTile({ icon, title, subtitle, badge, onPress }: { icon: IconName; title: string; subtitle: string; badge?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ width: '48%', opacity: pressed ? 0.85 : 1 })}>
      <View style={[styles.card, { gap: space(2), minHeight: 128 }]}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={22} color={colors.champagne} />
          </View>
          {!!badge && (
            <View style={{ minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 8, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.navy }}>{badge}</T>
            </View>
          )}
        </View>
        <T variant="label">{title}</T>
        <T variant="small">{subtitle}</T>
      </View>
    </Pressable>
  );
}

export function Row({ title, subtitle, right, onPress, first }: { title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; first?: boolean }) {
  const body = (
    <View style={[styles.row, { paddingVertical: 14, paddingHorizontal: 16, borderTopWidth: first ? 0 : 1, borderTopColor: colors.sand, gap: 12 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label" numberOfLines={1}>{title}</T>
        {subtitle ? <T variant="small" numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {right}
      {onPress && <Icon name="chevron" size={18} color={colors.muted} />}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ backgroundColor: pressed ? '#F6F0E0' : 'transparent' })}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function List({ children }: { children: ReactNode }) {
  return <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>{children}</View>;
}

export function Chips<T extends string>({ options, value, onChange, label }: { options: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <View style={{ gap: 8 }}>
      {label ? <T variant="small">{label}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((o) => (
          <Chip key={o.id} label={o.label} active={o.id === value} onPress={() => onChange(o.id)} />
        ))}
      </View>
    </View>
  );
}

export function Stepper({ label, value, onChange, min = 1, max = 24, format }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; format?: (n: number) => string }) {
  const btn = (text: string, next: number, a11y: string) => (
    <Pressable
      onPress={() => onChange(Math.min(max, Math.max(min, next)))}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.sand, backgroundColor: pressed ? colors.ivory : colors.white, alignItems: 'center', justifyContent: 'center' })}
    >
      <T style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 24, color: colors.navy }}>{text}</T>
    </Pressable>
  );
  return (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <T variant="label">{label}</T>
      <View style={[styles.row, { gap: 12 }]}>
        {btn('−', value - 1, 'إنقاص')}
        <T style={{ fontFamily: fonts.bold, fontSize: 18, minWidth: 64, textAlign: 'center', color: colors.navy }}>{format ? format(value) : value}</T>
        {btn('+', value + 1, 'زيادة')}
      </View>
    </View>
  );
}

export interface PaymentDraft {
  /** As typed, in new lira. */
  amount: string;
  method: PaymentMethod;
  reference: string;
}

/** Amount (prefilled with the catalog price), payment method and an optional reference. */
export function PaymentFields({ draft, onChange, suggested, referenceLabel = 'رقم الإيصال أو التحويل (اختياري)' }: { draft: PaymentDraft; onChange: (d: PaymentDraft) => void; suggested?: number; referenceLabel?: string }) {
  return (
    <View style={{ gap: space(3) }}>
      <Input
        label={suggested !== undefined ? `المبلغ المدفوع (السعر المقترح ${money(suggested)})` : 'المبلغ المدفوع'}
        keyboardType="decimal-pad"
        value={draft.amount}
        onChangeText={(t) => onChange({ ...draft, amount: t })}
        placeholder="0 = تجربة مجانية"
      />
      <Chips label="طريقة الدفع" options={PAYMENT_METHODS.map((m) => ({ id: m, label: PAYMENT_METHOD_LABEL[m] }))} value={draft.method} onChange={(method) => onChange({ ...draft, method })} />
      <Input label={referenceLabel} value={draft.reference} onChangeText={(reference) => onChange({ ...draft, reference })} />
    </View>
  );
}

export function paymentBody(d: PaymentDraft) {
  return { amount: parseLira(d.amount) ?? 0, method: d.method, ...(d.reference.trim() && { reference: d.reference.trim() }) };
}

/** Night hero used at the top of admin screens. */
export function Hero({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <View style={[styles.night, { gap: space(3) }]}>
      <T variant="small" style={{ color: colors.gold, letterSpacing: 0.5 }}>{kicker}</T>
      <T style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 38, color: colors.ivory }}>{title}</T>
      {children}
    </View>
  );
}
