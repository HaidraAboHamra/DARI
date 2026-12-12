import type { DiningFloor, DiningTab, PosRegister, Product } from '@dari/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, apiOrNull } from '@/lib/api';
import { TabView } from './tab-view';

/** One table's check: take the order in courses, send to the kitchen, serve, settle at the register. */
export default async function TabPage({ params }: { params: Promise<{ id: string; tabId: string }> }) {
  const { id, tabId } = await params;
  const tab = await apiOrNull<DiningTab>(`/merchant/businesses/${id}/dining/tabs/${tabId}`);
  if (!tab) notFound();
  const [menu, floor, registers] = await Promise.all([
    api<Product[]>(`/merchant/businesses/${id}/products`),
    api<DiningFloor>(`/merchant/businesses/${id}/dining/floor`),
    // Waiters cannot take money; the settle box shows only to who can.
    apiOrNull<PosRegister[]>(`/merchant/businesses/${id}/pos/registers`).catch(() => null),
  ]);
  const freeTables = floor.tables.filter((t) => !t.tab).map((t) => ({ id: t.id, label: t.label }));
  return (
    <div className="flex flex-col gap-4">
      <Link href={`/merchant/${id}/dining`} className="text-sm text-gold-deep">‹ الصالة</Link>
      <TabView businessId={id} initial={tab} menu={menu.filter((p) => p.isAvailable)} freeTables={freeTables} registers={registers?.filter((r) => r.isActive) ?? null} />
    </div>
  );
}
