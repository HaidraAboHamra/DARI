import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/primitives';
import { requirePermission } from '@/lib/guards';
import { WhatsAppLinkPanel } from './whatsapp-panel';

export const metadata: Metadata = { title: 'ربط واتساب' };

export default async function AdminWhatsAppPage() {
  await requirePermission('/admin/whatsapp', 'settings.manage');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="ربط واتساب" subtitle="رموز الدخول تُرسل للناس من حساب واتساب الذي تربطه هنا" />
      <WhatsAppLinkPanel />
      <ol className="card list-inside list-decimal space-y-1 p-5 text-sm text-muted">
        <li>افتح واتساب على هاتفك (يفضّل رقماً مخصصاً للمنصة).</li>
        <li>الإعدادات ← الأجهزة المرتبطة ← ربط جهاز.</li>
        <li>امسح الرمز الظاهر أعلاه. يتجدد كل 20 ثانية تقريباً.</li>
        <li>أبقِ الهاتف متصلاً بالإنترنت من وقت لآخر حتى لا ينفك الربط.</li>
      </ol>
    </div>
  );
}
