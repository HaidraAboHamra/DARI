import { DELIVERY_PROVIDER_LABEL, type Order, shopMayChooseBearer } from '@dari/contracts';
import { DELIVERY_STATUS_LABEL, localPhone, minutesText } from '@dari/contracts/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, ErrorText, T } from '@/components/ui';
import { api } from '@/lib/api';
import { call } from '@/lib/links';
import { useAction } from '@/lib/use-action';
import { colors, fonts, radius } from '@/theme';

/** A member of the shop's team who can carry an order. */
export interface ShopBearer {
  userId: string;
  name: string | null;
  phone: string;
}

/** Who brings this order, and where he is. Until he takes it the shop may change its mind. */
export function Bearer({ order: o, businessId, team, onChanged }: { order: Order; businessId: string; team: ShopBearer[]; onChanged(): void }) {
  const { busy, error, run } = useAction();
  const [choosing, setChoosing] = useState(false);
  const d = o.delivery;
  if (!d) return null;
  const open = shopMayChooseBearer(d);
  const give = (provider: 'dari' | 'shop', courierId: string | null) =>
    void run(async () => {
      await api.request(`/merchant/businesses/${businessId}/orders/${o.id}/delivery`, { method: 'PUT', body: { provider, courierId } });
      setChoosing(false);
      onChanged();
    });
  const choices = [
    { key: 'dari', label: DELIVERY_PROVIDER_LABEL.dari, on: d.provider === 'dari', give: () => give('dari', null) },
    { key: 'shop', label: 'المحل بنفسه', on: d.provider === 'shop' && !d.courierId, give: () => give('shop', null) },
    ...team.map((m) => ({ key: m.userId, label: m.name ?? localPhone(m.phone), on: d.provider === 'shop' && d.courierId === m.userId, give: () => give('shop', m.userId) })),
  ];
  return (
    <View style={{ backgroundColor: colors.ivory, borderRadius: radius.tile, padding: 12, gap: 8 }}>
      <T style={{ fontSize: 14, lineHeight: 22 }}>
        <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.navy }}>{d.courierName ?? DELIVERY_PROVIDER_LABEL[d.provider]}</T>
        {' · '}
        {d.provider === 'shop' && !d.courierName ? 'توصلونه بأنفسكم' : DELIVERY_STATUS_LABEL[d.status]}
        {d.etaMinutes !== null && d.status === 'picked_up' ? ` · يصل الزبون خلال ${minutesText(d.etaMinutes)}` : ''}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {d.courierPhone && <Button small variant="secondary" title="اتصل بالمندوب" onPress={() => call(d.courierPhone!)} />}
        {open && !choosing && <Button small variant="secondary" title="غيّر من يوصله" onPress={() => setChoosing(true)} />}
        {open && choosing && choices.map((c) => <Chip key={c.key} label={c.label} active={c.on} onPress={() => void (!busy && (c.on ? setChoosing(false) : c.give()))} />)}
      </View>
      <ErrorText message={error} />
    </View>
  );
}
