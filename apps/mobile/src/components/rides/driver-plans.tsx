import type { DriverHome, DriverPlanId } from '@dari/contracts';
import { money, percent } from '@dari/contracts/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { newId } from '@/lib/pos/ids';
import { useAction } from '@/lib/use-action';

/** Less commission for whoever drives a lot, paid from the wallet. */
export function DriverPlans({ plans, onHome }: { plans: DriverHome['plans']; onHome(home: DriverHome): void }) {
  const [key, setKey] = useState(newId);
  const { busy, error, run } = useAction();
  const buy = (plan: DriverPlanId) =>
    void run(async () => {
      onHome(await api.post<DriverHome>('/driver/subscribe', { plan, key }));
      setKey(newId());
      haptic.success();
    });
  return (
    <>
      {plans.map((p) => (
        <Card key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T variant="label">{p.label} · {money(p.price)}</T>
            <T variant="muted">عمولة {percent(p.commissionBps / 10_000)} فقط</T>
          </View>
          <Button small variant="secondary" title="اشترك" style={{ paddingHorizontal: 20 }} disabled={busy} onPress={() => confirmAction(`الاشتراك ${p.label}؟`, `يُدفع ${money(p.price)} من محفظتك.`, 'اشترك', () => buy(p.id))} />
        </Card>
      ))}
      <ErrorText message={error} />
    </>
  );
}
