/** A few points from the search to the door, and where things stand among them. */
export function StageLine({ labels, at }: { labels: readonly string[]; at: number }) {
  return (
    <ol className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }} aria-label="المراحل">
      {labels.map((label, i) => (
        <li key={label} aria-current={i === at ? 'step' : undefined} className="flex flex-col gap-1.5">
          <span className={`h-1.5 rounded-full ${i < at ? 'bg-gold' : i === at ? 'animate-pulse bg-gold' : 'bg-sand'}`} />
          <span className={`text-center text-xs ${i === at ? 'font-bold text-navy' : 'text-muted'}`}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
