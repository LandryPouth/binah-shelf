import { cn } from "@binah/ui/lib/utils";

/**
 * The bookshop behind the hero's words (owner's request of 01/01/2027, « l'ensemble me paraît vide »): rows
 * of books drawn in line, never filled (the colour belongs to the real shelf), from one edge of the screen to the other, fading out round the
 * words and above the real shelf. Where the mouse goes, the lines turn blue
 * (`--light-x`, `--light-y`, `--light`, set on the hero by shelf-reach.tsx). Drawing only: no title,
 * hidden from screen readers. Not on a phone, where the words already fill the screen.
 */
type Book = { w: number; h: number; lean?: boolean; gap?: number };

/** One stretch of each row (it repeats along the screen). Cut by hand so that the repeat is long and uneven. */
const ROWS: readonly (readonly Book[])[] = [
  [
    { w: 34, h: 128 }, { w: 22, h: 112 }, { w: 40, h: 140 }, { w: 28, h: 120 },
    { w: 36, h: 104 }, { w: 20, h: 126 }, { w: 26, h: 112, lean: true }, { w: 38, h: 134, gap: 74 },
    { w: 24, h: 116 }, { w: 42, h: 142 }, { w: 30, h: 108 }, { w: 34, h: 130 }, { w: 22, h: 118 },
    { w: 36, h: 124, gap: 58 }, { w: 28, h: 138 }, { w: 40, h: 114 }, { w: 24, h: 128 },
  ],
  [
    { w: 26, h: 118, gap: 46 }, { w: 38, h: 136 }, { w: 30, h: 110 }, { w: 20, h: 124 },
    { w: 42, h: 142 }, { w: 24, h: 114 }, { w: 34, h: 130 }, { w: 24, h: 110, lean: true },
    { w: 36, h: 122, gap: 88 }, { w: 22, h: 138 }, { w: 40, h: 128 }, { w: 28, h: 106 },
    { w: 32, h: 134 }, { w: 26, h: 116 }, { w: 38, h: 140 }, { w: 22, h: 120 },
  ],
];
const ROW = 176;
const SPACE = 4;
/** The sine of the 9 degrees a leaning book takes, as on the shelf below. */
const LEAN_SIN = 0.157;

/** Each row's books with their place along it, and the row's length. */
const LAID = ROWS.map((row) => {
  let x = 0;
  const books = row.map((book) => {
    x += (book.gap ?? 0) + (book.lean ? book.h * LEAN_SIN : 0);
    const at = x;
    x += book.w + SPACE;
    return { ...book, x: at };
  });
  return { books, length: x };
});

function Drawing({ id, line }: { id: string; line: string }) {
  return (
    <svg className="absolute inset-0 size-full">
      <defs>
        {LAID.map(({ books, length }, row) => (
          <pattern key={row} id={`${id}-${row}`} x={row * -140} y={row * ROW} width={length} height={ROW * ROWS.length} patternUnits="userSpaceOnUse">
            {books.map((book, index) => (
              <g key={index} transform={`translate(${book.x} ${ROW - 1})${book.lean ? " rotate(-9)" : ""}`} className={cn("fill-none", line)} strokeWidth="1">
                <rect x="0.5" y={-book.h} width={book.w} height={book.h} rx="2" />
                <path d={`M0.5 ${14 - book.h}h${book.w}M0.5 ${18 - book.h}h${book.w}`} />
              </g>
            ))}
            <path d={`M0 ${ROW - 0.5}H${length}`} className={line} />
          </pattern>
        ))}
      </defs>
      {LAID.map((_, row) => (
        <rect key={row} width="100%" height="100%" fill={`url(#${id}-${row})`} />
      ))}
    </svg>
  );
}

export function HeroWall() {
  return (
    <div
      aria-hidden="true"
      data-slot="hero-wall"
      className="pointer-events-none absolute inset-0 -z-10 hidden [mask-composite:intersect] [mask-image:radial-gradient(ellipse_44%_52%_at_50%_48%,transparent_66%,black_100%),linear-gradient(to_bottom,black_40%,transparent_62%)] desktop:block"
    >
      <div className="absolute inset-0 opacity-70">
        <Drawing id="mur" line="stroke-line-strong" />
      </div>
      <div className="absolute inset-0 opacity-(--light,0) [mask-image:radial-gradient(circle_340px_at_var(--light-x,50%)_var(--light-y,30%),black,transparent)] motion-safe:transition-opacity motion-safe:duration-500">
        <Drawing id="mur-eclaire" line="stroke-logo-wave-5" />
      </div>
    </div>
  );
}
