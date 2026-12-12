import type { BusinessRole, DiningFloor, VenueLayout } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { buttonClass } from '@/components/ui/button';
import { EmptyState, SectionHeader } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';
import { FloorView } from './floor-view';
import { DiningSettingsForm } from './settings-form';

/** «الصالة»: the restaurant floor live — who sits where, what is cooking, which table is calling. */
export default async function DiningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let floor: DiningFloor;
  try {
    floor = await api<DiningFloor>(`/merchant/businesses/${id}/dining/floor`);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'PLAN_FEATURE') {
      return <PaidGate businessId={id} title="خدمة الصالة والمطبخ خدمة مدفوعة" hint="طاولاتك على مخطط، النادل يأخذ الطلب من هاتفه، شاشة لكل محطة في المطبخ، و QR على كل طاولة ليطلب الزبون بنفسه — والحساب يُسدَّد عبر الكاشير." />;
    }
    if (err instanceof ApiError && err.status === 403) return <EmptyState title="هذه الصفحة لفريق الصالة والمطبخ" />;
    throw err;
  }
  const business = await api<{ role: BusinessRole | 'admin' }>(`/merchant/businesses/${id}`);
  const canManage = business.role === 'admin' || business.role === 'owner' || business.role === 'manager';
  const layouts = canManage ? (await api<VenueLayout[]>(`/merchant/businesses/${id}/layouts`).catch(() => [])).filter((l) => l.kind === 'restaurant') : [];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/merchant/${id}/kitchen`} className={buttonClass('night', 'sm')}>شاشة المطبخ</Link>
        {floor.layout && <Link href={`/merchant/${id}/dining/qr`} className={buttonClass('secondary', 'sm')}>طباعة QR الطاولات</Link>}
      </div>
      {floor.layout ? (
        <FloorView businessId={id} floor={floor} />
      ) : (
        <EmptyState title="اختر مخطط صالة المطعم" hint={canManage ? 'ارسم صالتك من «المخططات والمقاعد» (قالب «صالة مطعم») ثم اخترها بالأسفل.' : 'اطلب من المدير اختيار مخطط الصالة.'} />
      )}
      {canManage && (
        <section className="flex flex-col gap-3">
          <SectionHeader title="إعدادات الصالة والمطبخ" />
          <DiningSettingsForm businessId={id} floor={floor} layouts={layouts} />
        </section>
      )}
    </div>
  );
}
