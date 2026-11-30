import type { CSSProperties } from "react";
import { cn } from "../lib/utils.ts";

export type CoverMotif = "sun" | "band" | "frame" | "arch" | "stripes";

type CoverStyle = { surface: string; text: string; motif: string; shape: CoverMotif };

/**
 * Generated covers use tokens only (docs/design/tokens.md: covers may use the
 * illustration colours). Each palette: surface, text, motif.
 */
const PALETTES: Omit<CoverStyle, "shape">[] = [
  { surface: "bg-accent-deep", text: "text-paper", motif: "bg-sky" },
  { surface: "bg-illustration-rose", text: "text-ink", motif: "bg-accent-deep" },
  { surface: "bg-illustration-sage", text: "text-ink", motif: "bg-surface" },
  { surface: "bg-ink", text: "text-paper", motif: "bg-illustration-rose" },
  { surface: "bg-illustration-indigo", text: "text-ink", motif: "bg-accent" },
  { surface: "bg-sky", text: "text-ink", motif: "bg-surface" },
];
const SHAPES: CoverMotif[] = ["sun", "band", "frame", "arch", "stripes"];

function hash(text: string) {
  let h = 0;
  for (const char of text) h = (h * 31 + char.codePointAt(0)!) >>> 0;
  return h;
}

/** Same title → same cover, so a book looks the same everywhere. */
export function coverStyle(title: string): CoverStyle {
  const h = hash(title);
  return { ...PALETTES[h % PALETTES.length]!, shape: SHAPES[Math.floor(h / PALETTES.length) % SHAPES.length]! };
}

const MOTIF_SHAPE: Record<CoverMotif, string> = {
  sun: "-right-[20cqi] bottom-[16cqi] size-[78cqi] rounded-full",
  band: "inset-x-0 top-[46%] h-[18%]",
  frame: "inset-[6cqi] border-[1.2cqi] bg-transparent!",
  arch: "inset-x-[18cqi] bottom-0 h-[62%] rounded-t-full",
  stripes: "inset-x-0 top-[40%] bottom-0 opacity-60 [mask-image:repeating-linear-gradient(-45deg,black_0_4cqi,transparent_4cqi_9cqi)]",
};

export type BookCoverProps = {
  title: string;
  author?: string;
  /** The seller's own photo. Without one, a cover is generated — never an image found elsewhere. */
  photo?: { src: string; alt: string };
  className?: string;
  style?: CSSProperties;
};

/**
 * A book cover (`.cov` of binah.css): the seller's real photo, or a generated cover
 * (colour, motif, title in serif, author). Size it with `className` (`w-32`): text
 * scales with the cover width.
 */
export function BookCover({ title, author, photo, className, style }: BookCoverProps) {
  const base = "relative aspect-[2/3] overflow-hidden rounded-l-cover-spine rounded-r-cover shadow-cover @container";
  if (photo) {
    return (
      <div data-slot="book-cover" data-cover="photo" className={cn(base, "bg-mist", className)} style={style}>
        <img src={photo.src} alt={photo.alt} loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
      </div>
    );
  }
  const look = coverStyle(title);
  return (
    <div
      data-slot="book-cover"
      data-cover="generated"
      data-motif={look.shape}
      className={cn(base, "flex flex-col justify-between px-[10%] pt-[11%] pb-[10%]", look.surface, look.text, className)}
      style={style}
    >
      <span
        data-slot="book-cover-motif"
        aria-hidden="true"
        className={cn("absolute", look.motif, look.shape === "frame" && look.motif.replace("bg-", "border-"), MOTIF_SHAPE[look.shape])}
      />
      <span className="relative z-1 font-serif text-[17cqi] leading-[0.9] tracking-[-0.02em]">{title}</span>
      {author ? (
        <span className="relative z-1 text-[6.4cqi] font-semibold tracking-[0.08em] uppercase opacity-90">{author}</span>
      ) : null}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-r from-ink/20 via-transparent via-8% to-ink/5" />
    </div>
  );
}
