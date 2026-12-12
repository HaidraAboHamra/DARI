import { type DiningFloor, tableTitle } from '@dari/contracts';
import { headers } from 'next/headers';
import QRCode from 'qrcode';
import { reissueTableCode } from '@/actions/dining';
import { PrintButton } from '@/components/ui/print-button';
import { EmptyState } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { api } from '@/lib/api';

/** One printable card per table: scan → the table's menu, order, call the waiter, ask for the bill. */
export default async function TableQrPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [floor, business] = await Promise.all([
    api<DiningFloor>(`/merchant/businesses/${id}/dining/floor`),
    api<{ name: string; role: string }>(`/merchant/businesses/${id}`),
  ]);
  if (!floor.tables.length) return <EmptyState title="لا طاولات على مخطط الصالة" />;
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
  const canManage = ['admin', 'owner', 'manager'].includes(business.role);
  const cards = await Promise.all(
    floor.tables.map(async (t) => ({
      ...t,
      svg: await QRCode.toString(`${origin}/t/${t.code}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B1424', light: '#FFFFFF' } }),
    })),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <p className="flex-1 text-sm text-muted">اطبع البطاقات وضع كل واحدة على طاولتها. إن صُوِّر رمز طاولة أو نُقل، أعد إصداره فيتوقف القديم فوراً.</p>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3">
        {cards.map((t) => (
          <article key={t.id} className="card flex break-inside-avoid flex-col items-center gap-2 p-4 text-center">
            <p className="text-xs text-muted">{business.name}</p>
            <h3 className="font-display text-2xl font-bold text-navy">{tableTitle(t.label)}</h3>
            <div className="w-36 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: t.svg }} aria-label={`رمز QR لـ ${tableTitle(t.label)}`} />
            <p className="text-xs text-navy">امسح لتطلب أو تنادي النادل</p>
            {canManage && (
              <form action={async () => { 'use server'; await reissueTableCode(id, t.id); }} className="print:hidden">
                <SubmitButton variant="ghost" size="sm">أعد إصدار الرمز</SubmitButton>
              </form>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
