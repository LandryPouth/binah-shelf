import { cn } from "../lib/utils.ts";

export type MatchPillProps = {
  /** 0–100, rounded. */
  percent: number;
  /** The words after the figure (« pour vous »), from the app's messages. */
  label: string;
  className?: string;
};

/** « 94 % pour vous » on a recommendation (`.match` of binah.css). */
export function MatchPill({ percent, label, className }: MatchPillProps) {
  const value = Math.round(Math.min(100, Math.max(0, percent)));
  return (
    <span
      data-slot="match-pill"
      className={cn(
        "inline-flex h-5.5 items-center gap-1.25 rounded-full bg-surface px-2.25 text-[11px] font-medium whitespace-nowrap text-ink-2 shadow-line",
        className,
      )}
    >
      {/* narrow no-break space before %, as French typography wants */}
      <b className="font-semibold text-accent-strong">{`${value} %`}</b> {label}
    </span>
  );
}
