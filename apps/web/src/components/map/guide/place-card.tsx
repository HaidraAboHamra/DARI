import { directionsUrl, distanceLabel, DUTY_LABEL, OPEN_STATE_LABEL, type OpeningHours, whatsappUrl } from '@dari/contracts';
import Link from 'next/link';
import { Badge } from '@/components/ui/primitives';
import { buttonClass } from '@/components/ui/button';
import type { GuideLayer, ShownPin } from '@/lib/map-pins';
import { WEEKDAYS_AR } from '@/lib/weekdays';
import { glyphPath } from './glyphs';

const verified = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });

export function LayerGlyph({ layer, size = 'h-11 w-11' }: { layer: GuideLayer | undefined; size?: string }) {
  return (
    <span className={`grid ${size} shrink-0 place-items-center rounded-2xl`} style={{ backgroundColor: layer?.color ?? '#5A6B7B' }} aria-hidden>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={glyphPath(layer?.icon ?? '')} />
      </svg>
    </span>
  );
}

export function OpenBadge({ state }: { state: ShownPin['open'] }) {
  if (!state) return null;
  return <Badge tone={state === 'open' ? 'success' : state === 'closed' ? 'danger' : 'neutral'}>{OPEN_STATE_LABEL[state]}</Badge>;
}

export function DutyBadge({ pin }: { pin: ShownPin }) {
  const { state } = pin.onDuty;
  return state && <Badge tone="navy">{DUTY_LABEL[state]}</Badge>;
}

/** «المناوبة: من 20:00 حتى 08:00», or that the hours are not known. */
function dutyText({ onDuty: { state, shift } }: ShownPin): string | null {
  if (!state || !shift) return null;
  return shift.from && shift.to ? `المناوبة: من ${shift.from} حتى ${shift.to}` : 'مناوبة اليوم، وساعاتها غير معروفة. اتصل قبل أن تذهب.';
}

function Hours({ hours }: { hours: OpeningHours }) {
  return (
    <details className="text-sm">
      <summary className="min-h-8 cursor-pointer font-semibold text-navy">أوقات الدوام</summary>
      <ul className="mt-1 flex flex-col gap-1 text-muted">
        {WEEKDAYS_AR.map((name, day) => {
          const slots = hours.filter((h) => h.day === day);
          return (
            <li key={name} className="flex justify-between gap-4">
              <span>{name}</span>
              <span className="tabular-nums">{slots.length ? slots.map((s) => (s.open === s.close ? '24 ساعة' : `${s.open} حتى ${s.close}`)).join('، ') : 'مغلق'}</span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** Bottom card of the chosen place. */
export function PlaceCard({ pin, layer, onClose }: { pin: ShownPin; layer: GuideLayer | undefined; onClose(): void }) {
  const secondary = buttonClass('secondary', 'md', 'flex-1 whitespace-nowrap px-3');
  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-t-3xl bg-white p-4 shadow-[0_-12px_32px_-12px_rgba(11,20,36,.35)]" aria-label={pin.title}>
      <div className="flex items-start gap-3">
        <LayerGlyph layer={layer} size="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-navy">{pin.title}</h2>
          {pin.detail && <p className="text-sm text-muted">{pin.detail}</p>}
          {pin.addressHint && <p className="text-sm text-ink">{pin.addressHint}</p>}
        </div>
        <button type="button" onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted" aria-label="إغلاق البطاقة">
          ✕
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {pin.isAd && <Badge tone="gold">إعلان</Badge>}
        {pin.stop && <Badge tone="navy">المحطة {pin.stop}</Badge>}
        {pin.isSample && <Badge tone="gold">تجريبي</Badge>}
        <DutyBadge pin={pin} />
        <OpenBadge state={pin.open} />
        {pin.km !== null && <Badge>{distanceLabel(pin.km)} منك</Badge>}
      </div>
      {dutyText(pin) && <p className="text-sm font-semibold text-navy">{dutyText(pin)}</p>}
      {pin.openingHours?.length ? <Hours hours={pin.openingHours} /> : null}
      {pin.openingHours !== undefined && <p className="text-xs text-muted">آخر تحقق: {pin.lastVerifiedAt ? verified.format(new Date(pin.lastVerifiedAt)) : 'لم يُتحقَّق بعد'}</p>}
      <div className="flex flex-wrap gap-2">
        {pin.phone && (
          <a href={`tel:${pin.phone}`} className={buttonClass('primary', 'md', 'flex-1 px-3')}>
            اتصال
          </a>
        )}
        {pin.whatsapp && (
          <a href={whatsappUrl(pin.whatsapp)} target="_blank" rel="noopener noreferrer" className={secondary}>
            واتساب
          </a>
        )}
        <a href={directionsUrl(pin)} target="_blank" rel="noopener noreferrer" className={secondary}>
          الاتجاهات
        </a>
        {pin.guideHref && (
          <Link href={pin.guideHref} className={buttonClass('night', 'md', 'flex-1 whitespace-nowrap px-3')}>
            اقرأ عنه
          </Link>
        )}
        {pin.href && (
          <Link href={pin.href} className={secondary}>
            التفاصيل
          </Link>
        )}
      </div>
      {pin.slug && (
        <Link href={`/city-map/suggest?place=${encodeURIComponent(pin.slug)}`} prefetch={false} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-gold-deep underline underline-offset-4">
          صحّح معلومة
        </Link>
      )}
    </section>
  );
}
