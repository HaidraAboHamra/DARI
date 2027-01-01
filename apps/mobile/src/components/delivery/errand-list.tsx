import { type DeliveryTask, deliveryHeadline, isLiveDelivery } from '@dari/contracts';
import { DELIVERY_STATUS_LABEL, DELIVERY_TYPE_LABEL, money, timeAgo } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Badge, Card, styles, T } from '@/components/ui';

/** What a customer sent a courier for, newest first. */
export function ErrandList({ tasks }: { tasks: DeliveryTask[] }) {
  return tasks.map((t) => {
    const live = isLiveDelivery(t.status);
    return (
      <Card key={t.id} onPress={() => router.push(`/deliveries/${t.id}`)} style={{ gap: 4 }}>
        <View style={styles.row}>
          <T variant="label" style={{ flex: 1 }}>{DELIVERY_TYPE_LABEL[t.type]}</T>
          <Badge label={live ? deliveryHeadline(t) : DELIVERY_STATUS_LABEL[t.status]} tone={t.status === 'delivered' ? 'success' : live ? 'gold' : 'danger'} />
        </View>
        {t.itemDescription && <T numberOfLines={1}>{t.itemDescription}</T>}
        <T variant="muted">{money(t.fee)} · {timeAgo(t.createdAt)}</T>
      </Card>
    );
  });
}
