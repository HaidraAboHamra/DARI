import { ean13Modules, isValidEan13 } from '@dari/contracts';

/** EAN-13 drawn as SVG (sharp on any printer). Falls back to the digits alone for other formats. */
export function Ean13({ code, height = 44 }: { code: string; height?: number }) {
  if (!isValidEan13(code)) return <span className="font-mono text-sm" dir="ltr">{code}</span>;
  const bars = ean13Modules(code);
  // 11 quiet modules each side, then the 95 modules; digits underneath.
  const width = 95 + 22;
  return (
    <svg viewBox={`0 0 ${width} ${height + 10}`} className="h-auto w-full" role="img" aria-label={`باركود ${code}`} shapeRendering="crispEdges">
      <rect width={width} height={height + 10} fill="#fff" />
      {[...bars].map((b, i) => (b === '1' ? <rect key={i} x={11 + i} y={0} width={1} height={i < 3 || (i >= 45 && i < 50) || i >= 92 ? height + 4 : height} fill="#000" /> : null))}
      <text x={width / 2} y={height + 9} textAnchor="middle" fontSize="8" fontFamily="monospace" letterSpacing="1.5">
        {code}
      </text>
    </svg>
  );
}
