import { type BusinessBilling, LAYOUT_KIND_LABEL, LAYOUT_TEMPLATE_LABEL, LAYOUT_TEMPLATES, type VenueLayout } from '@dari/contracts';
import Link from 'next/link';
import { PaidGate } from '@/components/merchant/paid-gate';
import { SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { number } from '@/lib/format';
import { TemplateButton } from './template-button';

/** المخططات: the business' halls, buses and dining rooms, drawn once and reused for every event. */
export default async function PlansPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [billing, layouts] = await Promise.all([api<BusinessBilling>(`/merchant/businesses/${id}/billing`), api<VenueLayout[]>(`/merchant/businesses/${id}/layouts`)]);
  const active = new Set(billing.services.filter((s) => s.source).map((s) => s.service));
  if (!active.has('seating') && !active.has('guest_seating') && !active.has('dine_in')) {
    return <PaidGate businessId={id} title="مخطط الصالة والمقاعد خدمة مدفوعة" hint="ارسم صالتك أو باصك مرة واحدة: طاولات وصفوف ومناطق بأسعار، ثم اربطه بأي حفلة أو رحلة ليختار الزبون مقعده أو توزّع ضيوفك." />;
  }
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <SectionHeader title="مخططاتك" />
        {!layouts.length ? (
          <p className="text-sm text-muted">لا مخططات بعد. ابدأ من قالب جاهز ثم عدّله كما تشاء.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {layouts.map((l) => (
              <Link key={l.id} href={`/merchant/${id}/plans/${l.id}`} className="card flex flex-col gap-1 p-4 hover:border-gold">
                <span className="font-semibold text-navy">{l.name}</span>
                <span className="text-sm text-muted">{LAYOUT_KIND_LABEL[l.kind]} · {number(l.seats)} مقعد</span>
              </Link>
            ))}
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <SectionHeader title="ابدأ مخططاً جديداً من قالب" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LAYOUT_TEMPLATES.map((t) => <TemplateButton key={t} businessId={id} template={t} label={LAYOUT_TEMPLATE_LABEL[t]} />)}
        </div>
        <p className="text-xs text-muted">بعد الإنشاء تفتح لوحة الرسم: اسحب الطاولات والصفوف، غيّر عدد الكراسي، وأضف مناطق بأسعار (VIP، عائلات…).</p>
      </section>
    </div>
  );
}
