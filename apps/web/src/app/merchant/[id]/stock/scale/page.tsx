import type { InventoryItem, RetailSettings } from '@dari/contracts';
import { PaidGate } from '@/components/merchant/paid-gate';
import { BackLink } from '@/components/ui/back-link';
import { api } from '@/lib/api';
import { paidOrNull } from '@/lib/paid';
import { ScaleForm } from './scale-form';

export const metadata = { title: 'الميزان والملصقات' };

/** How the shop's label-printing scale encodes weight or price, so the till can read its stickers. */
export default async function ScalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = `/merchant/businesses/${id}/inventory`;
  const [settings, items] = await Promise.all([paidOrNull(api<RetailSettings>(`${base}/retail`)), paidOrNull(api<InventoryItem[]>(`${base}/items`))]);
  if (!settings || !items) return <PaidGate businessId={id} title="الميزان ضمن خدمة المخزون" hint="اقرأ ملصقات ميزان المحل على الكاشير: الصنف والوزن أو السعر من الباركود مباشرة." />;
  const plus = items.filter((i) => i.plu).map((i) => ({ plu: i.plu!, name: i.product.name, price: i.product.price, unit: i.unit }));
  return (
    <div className="flex flex-col gap-6">
      <BackLink href={`/merchant/${id}/stock`}>المخزون</BackLink>
      <ScaleForm businessId={id} initial={settings.scale} items={plus} />
    </div>
  );
}
