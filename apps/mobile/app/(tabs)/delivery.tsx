import { type BusinessDetail, type DeliveryTask, ERRAND_TEXT, ERRAND_TYPES } from '@dari/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrandForm } from '@/components/delivery/errand-form';
import { ErrandList } from '@/components/delivery/errand-list';
import { OrderTiles } from '@/components/delivery/order-tiles';
import { Button, Loading, Screen, Section, T } from '@/components/ui';
import { useAddresses } from '@/lib/addresses';
import { useAuth } from '@/lib/auth';
import { useMyErrands } from '@/lib/errands';
import { useApi } from '@/lib/query';
import { colors } from '@/theme';

/** «اطلب أي شيء»: a courier buys it or carries it. */
export default function Delivery() {
  const { user } = useAuth();
  // The kind lives in the address, so a tile on the home screen changes it even when this tab is already open.
  const asked = useLocalSearchParams<{ type?: string; shop?: string }>();
  const type = ERRAND_TYPES.find((t) => t === asked.type) ?? 'buy_for_me';
  const shop = useApi<BusinessDetail>(user && asked.shop ? `/businesses/by-slug/${encodeURIComponent(asked.shop)}` : null);
  const book = useAddresses();
  const mine = useMyErrands();
  const [round, setRound] = useState(0);

  const sent = (task: DeliveryTask) => {
    // The next errand starts from an empty form.
    setRound((n) => n + 1);
    router.setParams({ type: undefined, shop: undefined });
    void mine.refetch();
    router.push(`/deliveries/${task.id}`);
  };
  const b = shop.data;
  const from = b ? { text: [b.name, b.address].filter(Boolean).join('، '), location: b.location, phone: '' } : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ivory }}>
      <Screen refreshing={mine.isRefetching} onRefresh={user ? () => void mine.refetch() : undefined}>
        <View>
          <T variant="display">اطلب أي شيء</T>
          <T variant="muted">مندوب داري يشتريه لك أو ينقله، من أي مكان في سلمية</T>
        </View>
        {!user ? (
          <>
            <OrderTiles chosen={type} onPick={(t) => router.setParams({ type: t })} />
            <T variant="muted">{ERRAND_TEXT[type].ask} مثلاً: {ERRAND_TEXT[type].example}.</T>
            <Button title="سجّل دخولك واطلب" onPress={() => router.push('/login')} />
          </>
        ) : shop.isLoading || book.loading ? (
          <Loading />
        ) : (
          <ErrandForm key={`${asked.shop ?? ''}|${round}`} type={type} onType={(t) => router.setParams({ type: t })} shop={from} addresses={book.addresses} onSent={sent} />
        )}
        {!!mine.data?.items.length && (
          <Section title="توصيلاتي">
            <ErrandList tasks={mine.data.items} />
          </Section>
        )}
      </Screen>
    </SafeAreaView>
  );
}
