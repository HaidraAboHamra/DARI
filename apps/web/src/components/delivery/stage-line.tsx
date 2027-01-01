import { DELIVERY_STAGE_LABEL, type DeliveryStatus, deliveryStage } from '@dari/contracts';

/** Four points from the search to the door. */
export function StageLine({ status }: { status: DeliveryStatus }) {
  const at = deliveryStage(status);
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="مراحل التوصيل">
      {DELIVERY_STAGE_LABEL.map((label, i) => (
        <li key={label} aria-current={i === at ? 'step' : undefined} className="flex flex-col gap-1.5">
          <span className={`h-1.5 rounded-full ${i < at || status === 'delivered' ? 'bg-gold' : i === at ? 'animate-pulse bg-gold' : 'bg-sand'}`} />
          <span className={`text-center text-xs ${i === at ? 'font-bold text-navy' : 'text-muted'}`}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
