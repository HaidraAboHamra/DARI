import { formatMoney, type MerchantToday } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Card, T } from '@/components/ui';
import { useApi } from '@/lib/query';
import { colors, fonts, radius } from '@/theme';

function Stat({ label, value, tone = colors.ivory }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, gap: 2 }}>
      <T variant="small" style={{ color: '#F6F0E0B3' }}>{label}</T>
      <T style={{ fontFamily: fonts.bold, fontSize: 18, lineHeight: 28, color: tone }}>{value}</T>
    </View>
  );
}

function Tile({ label, hint, onPress, alert }: { label: string; hint: string; onPress: () => void; alert?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ minHeight: 76, padding: 12, borderRadius: radius.tile, backgroundColor: colors.white, borderWidth: alert ? 2 : 1, borderColor: alert ? colors.gold : colors.sand, gap: 2 }}>
        <T variant="label">{label}</T>
        <T variant="small" numberOfLines={2}>{hint}</T>
      </View>
    </Pressable>
  );
}

/**
 * The owner's day at a glance, followed by the doors into the back office. Sections the
 * business has not subscribed to simply do not appear.
 */
export function TodayCard({ businessId, vertical }: { businessId: string; vertical?: string }) {
  const q = useApi<MerchantToday>(`/merchant/businesses/${businessId}/today`, undefined, { refetchInterval: 60_000 });
  const t = q.data;
  const has = (s: string) => !!t?.services.includes(s as never);
  const lira = t?.money?.cash.find((c) => c.currency === 'SYP')?.amount ?? 0;
  const dollars = t?.money?.cash.find((c) => c.currency === 'USD')?.amount ?? 0;

  return (
    <View style={{ gap: 12 }}>
      {t && <Card style={{ backgroundColor: colors.navy, borderColor: colors.navy, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 30, color: colors.champagne, flex: 1 }}>يومك</T>
          {t.rate ? <T variant="small" style={{ color: colors.champagne }}>الدولار {number(t.rate)}</T> : null}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 12 }}>
          {t.till && <Stat label="مبيعات المحل" value={money(t.till.netSales)} />}
          {t.till && <Stat label="ربح المحل" value={money(t.till.grossProfit)} tone={colors.champagne} />}
          <Stat label={`طلبات أونلاين (${number(t.online.orders)})`} value={money(t.online.revenue)} />
          {t.money && <Stat label="في الصندوق" value={dollars ? `${money(lira)} + ${formatMoney(dollars, 'USD')}` : money(lira)} />}
          {t.money && <Stat label="لنا عند الزبائن" value={money(t.money.receivable)} tone={colors.champagne} />}
          {t.money && <Stat label="علينا للموردين" value={money(t.money.payable)} />}
        </View>
        {!!t.till?.flagged && <T variant="small" style={{ color: colors.champagne }}>{number(t.till.flagged)} فاتورة معلّمة للمراجعة</T>}
      </Card>}

      {/* Every door into the back office in one grid, so the live orders stay near the top. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {vertical === 'food' && <Tile label="الصالة والطاولات" hint="افتح طاولة، أرسل للمطبخ، قدّم الجاهز" alert onPress={() => router.push(`/merchant/dining/${businessId}`)} />}
        {has('pos') && <Tile label="الكاشير" hint="بيع في المحل، يعمل دون إنترنت" onPress={() => router.push(`/pos/${businessId}`)} />}
        {(has('ledger') || has('accounting')) && (
          <Tile
            label="الديون"
            hint={t?.money?.topDebtors.length ? `أكبرها: ${t.money.topDebtors[0]!.name}` : 'الزبائن والموردون والدفعات'}
            onPress={() => router.push(`/merchant/debts/${businessId}`)}
          />
        )}
        {has('inventory') && (
          <Tile
            label="المخزون"
            hint={t?.stock?.lowCount ? `${number(t.stock.lowCount)} صنف قارب النفاد` : t?.stock?.expiring.length ? `${number(t.stock.expiring.length)} دفعة تقترب صلاحيتها` : 'الأصناف والجرد والمشتريات'}
            alert={!!t?.stock?.lowCount || !!t?.stock?.expiring.length}
            onPress={() => router.push(`/merchant/stock/${businessId}`)}
          />
        )}
        {(has('ledger') || has('accounting') || has('inventory')) && <Tile label="التقارير وسعر الصرف" hint="الأرباح، الصناديق، الدولار" onPress={() => router.push(`/merchant/reports/${businessId}`)} />}
        <Tile label="المخططات والمقاعد" hint="مخطط الصالة أو الباص وحجز المقاعد" onPress={() => router.push(`/merchant/seating/${businessId}`)} />
        <Tile label="باقتي والخدمات" hint="الباقة والإضافات والدفعات" onPress={() => router.push(`/merchant/plan/${businessId}`)} />
      </View>
    </View>
  );
}
