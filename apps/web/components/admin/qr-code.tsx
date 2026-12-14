import { encodeQr, qrSvgPath } from "@/lib/qr-code";

/**
 * A QR code drawn as one SVG path (story 10-07): dark modules in the ink token on the surface
 * token, with its quiet zone, so any phone camera reads it on either theme. `label` names it.
 */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { path, size } = qrSvgPath(encodeQr(value));
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={className}>
      <rect width={size} height={size} className="fill-surface" />
      <path d={path} className="fill-ink" />
    </svg>
  );
}
