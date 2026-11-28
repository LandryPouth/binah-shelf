import { useId, type CSSProperties } from "react";
import { cn } from "../lib/utils.ts";

/**
 * The Binah Shelf logo, drawn from docs/design/brand/*.svg: three books (the left one
 * tilted) cut out of blue waves, a red dot, and the "BiShlf" wordmark. The
 * abbreviation exists only here; any other visible text says "Binah Shelf".
 *
 * - `size`: height of the mark in px. Below 24 px the flat favicon mark is used.
 * - `variant`: `full` (mark + wordmark), `mark` (mark alone), `mono` (one colour,
 *   `currentColor`, accent-strong by default).
 * - `onDark`: wordmark in paper / light blue for dark backgrounds.
 */
export type LogoProps = {
  size?: number;
  variant?: "full" | "mark" | "mono";
  onDark?: boolean;
  className?: string;
};

const FLAT_BELOW = 24;

// Book spines in the 100×100 viewBox of the brand files.
const BOOKS = [
  { x: 25, y: 26, height: 60, transform: "rotate(-12 25 86)" },
  { x: 44, y: 22, height: 64 },
  { x: 65, y: 34, height: 52 },
] as const;

// Concentric waves from the bottom-left corner of the tilted book, darkest first.
const WAVES = [
  { r: 104, fill: "fill-logo-wave-1" },
  { r: 90, fill: "fill-logo-wave-2" },
  { r: 76, fill: "fill-logo-wave-3" },
  { r: 62, fill: "fill-logo-wave-4" },
  { r: 49, fill: "fill-logo-wave-5" },
  { r: 37, fill: "fill-logo-wave-6" },
  { r: 25, fill: "fill-logo-wave-7" },
  { r: 13, fill: "fill-logo-wave-8" },
] as const;

// The favicon gives each book one flat colour instead of the waves.
const FLAT_FILLS = ["fill-logo-wave-6", "fill-logo-wave-4", "fill-logo-wave-2"] as const;

function Books({ fills }: { fills?: readonly string[] }) {
  return BOOKS.map((book, index) => (
    <rect
      key={book.x}
      className={fills?.[index]}
      x={book.x}
      y={book.y}
      width={16}
      height={book.height}
      rx={3}
      transform={"transform" in book ? book.transform : undefined}
    />
  ));
}

function Mark({ size, kind }: { size: number; kind: "waves" | "flat" | "mono" }) {
  const clipId = `bs-logo-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" data-mark={kind} className="shrink-0">
      <g transform="translate(-0.5 0.5)">
        {kind === "waves" && (
          <>
            <defs>
              <clipPath id={clipId}>
                <Books />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clipId})`}>
              {WAVES.map((wave) => (
                <circle key={wave.r} className={wave.fill} cx={25} cy={86} r={wave.r} />
              ))}
            </g>
            <circle className="fill-dot" cx={82} cy={20} r={7} />
          </>
        )}
        {kind === "flat" && (
          <>
            <Books fills={FLAT_FILLS} />
            <circle className="fill-dot" cx={82} cy={20} r={8} />
          </>
        )}
        {kind === "mono" && (
          <g className="fill-current">
            <Books />
            <circle cx={82} cy={20} r={7} />
          </g>
        )}
      </g>
    </svg>
  );
}

/**
 * The mark alone, in one colour (`currentColor`) and hidden from screen readers:
 * for a tile that already says « Binah Shelf » next to it (a toast).
 */
export function LogoMark({ size = 20 }: { size?: number }) {
  return <Mark size={size} kind="mono" />;
}

export function Logo({ size = 36, variant = "full", onDark = false, className }: LogoProps) {
  const mono = variant === "mono";
  const kind = mono ? "mono" : size < FLAT_BELOW ? "flat" : "waves";
  const wordmarkStyle: CSSProperties = { fontSize: Math.round(size * 0.83) };
  return (
    <span
      role="img"
      aria-label="Binah Shelf"
      className={cn(
        "inline-flex items-center leading-none",
        mono && (onDark ? "text-paper" : "text-accent-strong"),
        className,
      )}
      style={{ gap: Math.round(size * 0.27) }}
    >
      <Mark size={size} kind={kind} />
      {variant !== "mark" && (
        <span data-wordmark aria-hidden="true" className="font-serif tracking-[-0.01em]" style={wordmarkStyle}>
          <span className={cn(!mono && (onDark ? "text-paper" : "text-ink"))}>Bi</span>
          <span className={cn(!mono && (onDark ? "text-logo-wave-7" : "text-accent-strong"))}>Shlf</span>
        </span>
      )}
    </span>
  );
}
