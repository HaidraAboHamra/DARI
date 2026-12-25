'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { type WhatsAppStatus, whatsappLogout, whatsappStatus } from '@/actions/whatsapp';

const STATE_TEXT: Record<string, string> = {
  starting: 'جارٍ تشغيل واتساب على السيرفر…',
  authenticated: 'تم المسح، جارٍ الاتصال…',
  disconnected: 'انقطع الاتصال، جارٍ إعادة المحاولة…',
  auth_failure: 'فشل الربط. اضغط «فك الربط» ثم امسح رمزاً جديداً.',
  error: 'تعذّر تشغيل واتساب على السيرفر، تُعاد المحاولة تلقائياً.',
};

export function WhatsAppLinkPanel() {
  const [s, setS] = useState<WhatsAppStatus | null>(null);
  const [pending, start] = useTransition();

  const refresh = useCallback(async () => setS(await whatsappStatus()), []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const unlink = () => {
    if (!confirm('فك ربط واتساب؟ لن تصل رموز الدخول لأحد حتى تربطه من جديد.')) return;
    start(async () => {
      await whatsappLogout();
      await refresh();
    });
  };

  let body: React.ReactNode;
  if (!s) body = <p className="text-muted">جارٍ التحميل…</p>;
  else if (s.unreachable) body = <p className="text-danger">تعذّر الوصول لخدمة واتساب على السيرفر. حدّث الصفحة بعد قليل.</p>;
  else if (!s.configured) body = <p className="text-muted">خدمة واتساب غير مفعّلة على هذه النسخة من المنصة.</p>;
  else if (s.state === 'ready')
    body = (
      <div className="flex flex-col items-center gap-3">
        <p className="text-lg font-bold text-success">✔ مرتبط{s.phone ? <> بالرقم <span dir="ltr">+{s.phone}</span></> : null}</p>
        <p className="text-sm text-muted">رموز الدخول تُرسل الآن من هذا الحساب.</p>
        <button type="button" onClick={unlink} disabled={pending} className="rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? '…' : 'فك الربط'}
        </button>
      </div>
    );
  else if (s.state === 'qr' && s.qr)
    body = (
      <div className="flex flex-col items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from the gateway */}
        <img src={s.qr} alt="رمز QR لربط واتساب" width={280} height={280} className="rounded-lg bg-[#fff] p-2" />
        <p className="text-sm text-muted">غير مرتبط بعد — امسح الرمز من هاتفك.</p>
      </div>
    );
  else
    body = (
      <div className="flex flex-col items-center gap-3">
        <p className="text-muted">{STATE_TEXT[s.state ?? ''] ?? `الحالة: ${s.state}`}</p>
        {s.state === 'auth_failure' && (
          <button type="button" onClick={unlink} disabled={pending} className="rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            فك الربط
          </button>
        )}
      </div>
    );

  return <div className="card flex min-h-64 items-center justify-center p-6 text-center">{body}</div>;
}
