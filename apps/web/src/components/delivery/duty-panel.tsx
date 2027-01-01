import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { Gps } from './use-duty';

const GPS_HELP: Partial<Record<Gps, string>> = {
  asking: 'نحدد موقعك…',
  denied: 'الموقع مغلق لهذا الموقع. اسمح به من إعدادات المتصفح ثم أعد المحاولة: بلا موقعك لا نعرف الأقرب.',
  failed: 'تعذّر تحديد موقعك. تأكد من تشغيل الموقع في الهاتف ثم أعد المحاولة.',
};

interface Props {
  online: boolean;
  gps: Gps;
  /** Under the title: what happens now, or what starting brings. */
  hint: string;
  pending: boolean;
  onStart(): void;
  onStop(): void;
  stats: [label: string, value: string][];
  children?: ReactNode;
}

/** On or off duty, and the day so far. */
export function DutyPanel({ online, gps, hint, pending, onStart, onStop, stats, children }: Props) {
  return (
    <section className={`flex flex-col gap-4 rounded-[2rem] p-5 ${online ? 'night text-ivory' : 'card'}`}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className={`text-xl font-bold ${online ? '' : 'text-navy'}`}>{online ? 'أنت متصل' : 'أنت خارج الدوام'}</p>
          <p className={`text-sm ${online ? 'text-ivory/80' : 'text-muted'}`}>{hint}</p>
        </div>
        {online ? (
          <Button type="button" variant="secondary" className="shrink-0 whitespace-nowrap !border-champagne/60 !text-champagne" disabled={pending} onClick={onStop}>إنهاء الدوام</Button>
        ) : (
          <Button type="button" size="lg" className="shrink-0 whitespace-nowrap" disabled={gps === 'asking'} onClick={onStart}>ابدأ الدوام</Button>
        )}
      </div>
      {GPS_HELP[gps] && <p role="status" className={`text-sm ${online ? 'text-champagne' : 'text-danger'}`}>{GPS_HELP[gps]}</p>}
      <dl className="grid grid-cols-3 gap-2 text-center">
        {stats.map(([label, value]) => (
          <div key={label} className={`rounded-2xl px-1 py-3 ${online ? 'bg-white/10' : 'bg-ivory'}`}>
            <dt className={`text-xs ${online ? 'text-ivory/80' : 'text-muted'}`}>{label}</dt>
            <dd className={`font-bold tabular-nums ${online ? '' : 'text-navy'}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {children && <p className={`text-xs ${online ? 'text-ivory/70' : 'text-muted'}`}>{children}</p>}
    </section>
  );
}
