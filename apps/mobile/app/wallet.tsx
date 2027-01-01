import {
  parseLira,
  type ReferralOverview,
  TOPUP_CHANNEL_LABEL,
  TOPUP_STATUS_LABEL,
  type TopupChannel,
  type TopupRequest,
  WALLET_TX_LABEL,
  type WalletEntry,
  type WalletLookup,
  type WalletMoveResult,
  type WalletOverview,
  type Withdrawal,
  WITHDRAWAL_CHANNEL_LABEL,
  WITHDRAWAL_CHANNELS,
  WITHDRAWAL_STATUS_LABEL,
  type WithdrawalChannel,
} from '@dari/contracts';
import { money, timeAgo } from '@dari/contracts/i18n';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Share, View } from 'react-native';
import { Icon, type IconName } from '@/components/icons';
import { Badge, Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { newId } from '@/lib/pos/ids';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

type Mode = 'topup' | 'send' | 'cashin' | 'withdraw';
/** What was typed in new lira, in stored units (0 while it is not an amount). */
const units = (s: string) => parseLira(s) ?? 0;

/** «محفظة داري»: balance, top-up by mobile money, send to a friend, and (for agents/drivers) cash-in. */
export default function Wallet() {
  const { user } = useAuth();
  const q = useApi<WalletOverview>(user ? '/wallet' : null);
  const withdrawals = useApi<Withdrawal[]>(user ? '/wallet/withdrawals' : null);
  const referral = useApi<ReferralOverview>(user ? '/referrals/me' : null);
  const [mode, setMode] = useState<Mode | null>(null);
  const w = q.data;

  if (!user) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'محفظة داري' }} />
        <Empty title="محفظتك في داري" hint="ادخل برقم موبايلك لتشحن رصيدك وتدفع به.">
          <Button title="تسجيل الدخول" onPress={() => router.push('/login')} />
        </Empty>
      </Screen>
    );
  }
  if (!w) return <Loading />;

  const actions: { mode: Mode; label: string; icon: IconName }[] = [
    { mode: 'topup', label: 'اشحن', icon: 'card' },
    { mode: 'send', label: 'حوّل لصديق', icon: 'share' },
    ...(w.cashIn ? [{ mode: 'cashin' as const, label: 'اشحن لزبون', icon: 'users' as const }] : []),
    ...(w.balance > 0 ? [{ mode: 'withdraw' as const, label: 'اسحب', icon: 'receipt' as const }] : []),
  ];
  const done = async () => {
    setMode(null);
    await Promise.all([q.refetch(), withdrawals.refetch(), referral.refetch()]);
  };

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: 'محفظة داري' }} />
      <View style={[styles.night, { gap: 6 }]}>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>رصيدك</T>
        <T style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 48, color: w.balance < 0 ? '#F2A28F' : colors.champagne }}>{money(w.balance)}</T>
        {w.creditLimit > 0 && <T variant="small" style={{ color: '#F6F0E0B3' }}>{w.balance < 0 ? `نقد مستحق لداري · الحد ${money(w.creditLimit)}` : `يمكن أن ينزل حتى −${money(w.creditLimit)}`}</T>}
        {w.cashIn && (
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.champagne, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginTop: 4 }}>
            <T variant="small" style={{ color: colors.navy, fontWeight: '700' }}>نقطة شحن معتمدة · {w.cashIn.label}</T>
          </View>
        )}
      </View>

      <View style={[styles.row, { gap: 10 }]}>
        {actions.map((a) => (
          <Pressable
            key={a.mode}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === a.mode }}
            onPress={() => setMode(mode === a.mode ? null : a.mode)}
            style={({ pressed }) => ({
              flex: 1,
              alignItems: 'center',
              gap: 6,
              paddingVertical: 14,
              borderRadius: 18,
              backgroundColor: mode === a.mode ? colors.navy : colors.white,
              borderWidth: 1,
              borderColor: mode === a.mode ? colors.navy : colors.sand,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Icon name={a.icon} size={22} color={mode === a.mode ? colors.champagne : colors.navy} />
            <T variant="label" style={{ color: mode === a.mode ? colors.ivory : colors.navy }}>{a.label}</T>
          </Pressable>
        ))}
      </View>

      {mode === 'topup' && <TopupForm w={w} onDone={done} />}
      {(mode === 'send' || mode === 'cashin') && <SendForm cashIn={mode === 'cashin'} onDone={done} />}
      {mode === 'withdraw' && <WithdrawForm max={w.balance} onDone={done} />}

      {referral.data?.enabled && <ReferralCard r={referral.data} onDone={done} />}

      {!!withdrawals.data?.length && (
        <Section title="طلبات السحب">
          {withdrawals.data.map((x) => (
            <Card key={x.id} style={{ gap: 4 }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <T variant="label">{money(x.amount)} · {WITHDRAWAL_CHANNEL_LABEL[x.channel]}</T>
                <Badge tone={x.status === 'paid' ? 'success' : x.status === 'rejected' ? 'danger' : 'gold'} label={WITHDRAWAL_STATUS_LABEL[x.status]} />
              </View>
              <T variant="small">{timeAgo(x.createdAt)}{x.note ? ` · ${x.note}` : ''}</T>
            </Card>
          ))}
        </Section>
      )}

      {!!w.topups.length && (
        <Section title="طلبات الشحن">
          {w.topups.map((t) => <TopupRow key={t.id} t={t} />)}
        </Section>
      )}

      <Section title="آخر الحركات">
        {w.entries.length === 0 ? <T variant="muted">لا حركات بعد. اشحن رصيدك لتدفع بضغطة في داري.</T> : w.entries.map((e) => <EntryRow key={e.id} e={e} />)}
      </Section>
    </Screen>
  );
}

function TopupForm({ w, onDone }: { w: WalletOverview; onDone: () => Promise<void> }) {
  const [channel, setChannel] = useState<TopupChannel | null>(w.channels[0]?.channel ?? null);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = w.channels.find((c) => c.channel === channel);

  if (!w.channels.length) {
    return (
      <Card style={{ gap: 6 }}>
        <T variant="label">الشحن بالتحويل غير متاح الآن</T>
        <T variant="muted">اشحن نقداً عند أي سائق داري أو وكيل شحن معتمد.</T>
      </Card>
    );
  }
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/wallet/topups', { channel, amount: units(amount), reference: reference.trim() });
      haptic.success();
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 12 }}>
      <T variant="label">١. اختر المحفظة التي تحوّل منها</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {w.channels.map((c) => <Chip key={c.channel} label={TOPUP_CHANNEL_LABEL[c.channel]} active={channel === c.channel} onPress={() => setChannel(c.channel)} />)}
      </ScrollView>
      {target && (
        <View style={{ backgroundColor: colors.ivory, borderRadius: 14, padding: 12, gap: 2 }}>
          <T variant="small">٢. حوّل المبلغ إلى</T>
          {/* Isolated left-to-right: «0933 123 456» must not be reordered by the Arabic line. */}
          <T selectable style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 32, color: colors.navy }}>{`\u2066${target.account}\u2069`}</T>
          {!!target.holder && <T variant="small">باسم: {target.holder}</T>}
        </View>
      )}
      <Input label="٣. المبلغ الذي حوّلته (ل.س)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={`من ${money(w.minTopup)}`} />
      <Input label="٤. رقم العملية من رسالة التحويل" value={reference} onChangeText={setReference} autoCapitalize="characters" placeholder="مثلاً 834512907" />
      <ErrorText message={error} />
      <Button title="أرسلت التحويل" loading={busy} disabled={!channel || units(amount) <= 0 || reference.trim().length < 4} onPress={() => void submit()} />
      <T variant="small">نطابق رقم العملية مع رسالة التحويل ثم يُضاف المبلغ لرصيدك، عادة خلال ساعات العمل.</T>
    </Card>
  );
}

/** Send to a friend, or (cash-in point) credit a customer who paid cash. The recipient's name is shown before money moves. */
function SendForm({ cashIn, onDone }: { cashIn: boolean; onDone: () => Promise<void> }) {
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [who, setWho] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  // One attempt id per form fill: a retry after a lost response cannot move the money twice.
  const [key, setKey] = useState(newId);

  const check = async () => {
    setError(null);
    setWho(null);
    try {
      setWho((await api.get<WalletLookup>('/wallet/lookup', { phone: phone.trim() })).name);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const send = () => {
    const value = units(amount);
    confirmAction(cashIn ? 'شحن رصيد زبون' : 'تحويل', `${money(value)} إلى ${who}${cashIn ? '\nتأكد أنك استلمت المبلغ نقداً.' : ''}`, cashIn ? 'استلمت، اشحن' : 'حوّل', async () => {
      setBusy(true);
      setError(null);
      try {
        const r = await api.post<WalletMoveResult>(cashIn ? '/wallet/cash-in' : '/wallet/transfer', { phone: phone.trim(), amount: value, key, ...(!cashIn && note.trim() && { note: note.trim() }) });
        haptic.success();
        setOk(`تم: ${money(value)} إلى ${r.counterparty}`);
        setPhone('');
        setAmount('');
        setNote('');
        setWho(null);
        setKey(newId());
        await onDone();
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    });
  };
  return (
    <Card style={{ gap: 12 }}>
      {cashIn && <T variant="muted">استلم المبلغ نقداً من الزبون أولاً، ثم اشحنه لرقمه. يُخصم من رصيدك.</T>}
      <Input
        label="رقم موبايل المستلم"
        value={phone}
        onChangeText={(v) => {
          setPhone(v);
          setWho(null);
        }}
        onBlur={() => phone.trim().length >= 9 && void check()}
        keyboardType="phone-pad"
        placeholder="09XXXXXXXX"
      />
      {who && (
        <View style={[styles.row, { gap: 8 }]}>
          <Icon name="check" color={colors.success} />
          <T variant="label">{who}</T>
        </View>
      )}
      <Input label="المبلغ (ل.س)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      {!cashIn && <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="مثلاً: حصتي من العشاء" maxLength={120} />}
      <ErrorText message={error} />
      {ok && <T style={{ color: colors.success }}>{ok}</T>}
      <Button title={cashIn ? 'اشحن للزبون' : 'تابع'} loading={busy} disabled={!who || units(amount) <= 0} onPress={send} />
    </Card>
  );
}

function TopupRow({ t }: { t: TopupRequest }) {
  return (
    <Card style={{ gap: 4 }}>
      <View style={styles.row}>
        <T variant="label" style={{ flex: 1 }}>{money(t.amount)} · {TOPUP_CHANNEL_LABEL[t.channel]}</T>
        <Badge label={TOPUP_STATUS_LABEL[t.status]} tone={t.status === 'approved' ? 'success' : t.status === 'rejected' ? 'danger' : 'gold'} />
      </View>
      <T variant="small">رقم العملية {t.reference} · {timeAgo(t.createdAt)}</T>
      {t.note && <T variant="small" style={{ color: colors.danger }}>{t.note}</T>}
    </Card>
  );
}

function EntryRow({ e }: { e: WalletEntry }) {
  const inflow = e.amount > 0;
  return (
    <View style={[styles.row, { gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.sand }]}>
      <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: inflow ? '#286C4E1A' : colors.ivory }}>
        <Icon name={inflow ? 'check' : 'share'} color={inflow ? colors.success : colors.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <T variant="label">{WALLET_TX_LABEL[e.kind]}</T>
        <T variant="small" numberOfLines={1}>{[e.memo, timeAgo(e.createdAt)].filter(Boolean).join(' · ')}</T>
      </View>
      <T variant="label" style={{ color: inflow ? colors.success : colors.navy }}>{`${inflow ? '+' : '−'}${money(Math.abs(e.amount))}`}</T>
    </View>
  );
}

/** Earnings out to a mobile wallet, or cash at the Dari office. The amount is held at once. */
function WithdrawForm({ max, onDone }: { max: number; onDone: () => Promise<void> }) {
  const [channel, setChannel] = useState<WithdrawalChannel>('syriatel_cash');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/wallet/withdrawals', { amount: units(amount), channel, account });
      haptic.success();
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: 12 }}>
      <T variant="label">إلى أين نحوّل أرباحك؟</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {WITHDRAWAL_CHANNELS.map((c) => <Chip key={c} label={WITHDRAWAL_CHANNEL_LABEL[c]} active={channel === c} onPress={() => setChannel(c)} />)}
      </ScrollView>
      <Input label="المبلغ (ل.س)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={`حتى ${money(max)}`} />
      {channel !== 'office_cash' && <Input label="رقم حسابك" value={account} onChangeText={setAccount} keyboardType="phone-pad" placeholder="09xxxxxxxx" />}
      <ErrorText message={error} />
      <Button title="اطلب السحب" loading={busy} disabled={units(amount) <= 0 || (channel !== 'office_cash' && account.trim().length < 6)} onPress={() => void submit()} />
      <T variant="small">يُحجز المبلغ من رصيدك فوراً، ونحوّله خلال يوم عمل. إن تعذّر يعود لرصيدك.</T>
    </Card>
  );
}

/** «ادعُ صديقاً»: share my code, or enter a friend's code in the first days. */
function ReferralCard({ r, onDone }: { r: ReferralOverview; onDone: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const redeem = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post('/referrals/redeem', { code: code.trim().toUpperCase() });
      haptic.success();
      await onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const share = () => void Share.share({ message: `جرّب تطبيق داري في سلمية: أكل، مشاوير، ومتاجر. استخدم رمزي ${r.code} وخذ ${money(r.inviteeReward)} هدية بعد أول طلب.` });
  return (
    <Card style={{ gap: 10 }}>
      <T variant="label">ادعُ صديقاً واربحا معاً 🎁</T>
      <T variant="muted">عندما يكمل صديقك أول طلب أو مشوار: لك {money(r.inviterReward)} وله {money(r.inviteeReward)}.</T>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={{ flex: 1, backgroundColor: colors.ivory, borderRadius: 14, paddingVertical: 10, alignItems: 'center' }}>
          <T selectable style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 36, letterSpacing: 6, color: colors.navy }}>{`\u2066${r.code}\u2069`}</T>
        </View>
        <Button title="شارك" variant="night" onPress={share} />
      </View>
      {r.invited > 0 && <T variant="small">دعوت {r.invited} · كسبت {money(r.earned)}</T>}
      {r.redeemed && <T variant="small">أدخلت رمز {r.redeemed.code}{r.redeemed.rewarded ? ' ووصلتك الهدية ✓' : ' · تصلك الهدية بعد أول طلب'}</T>}
      {r.canRedeem && (
        <>
          <Input label="معك رمز من صديق؟" value={code} onChangeText={setCode} autoCapitalize="characters" maxLength={6} />
          <ErrorText message={error} />
          <Button title="تفعيل الرمز" variant="secondary" loading={busy} disabled={code.trim().length !== 6} onPress={() => void redeem()} />
        </>
      )}
    </Card>
  );
}
