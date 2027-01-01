import { BookCover } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import { coverPlace } from "@/components/catalog/shelf-book";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { bookHref } from "@/lib/search";
import type { ShopWindow, WindowBook } from "@/lib/shop-windows";
import { storeHref } from "@/lib/stores";
import { GROUND, Planter, Street } from "./shop-street";

/*
 * A bookshop drawn with one pen: near-white walls, fine outlines, and colour only on the awning and the door. Behind it a paler
 * street; inside, lamps and shelves. The books in the window, their prices, the sign and the door are real: they are
 * laid over the drawing at its own measures, so that the whole scales as one picture.
 *
 * Two drawings of the same shop, `wide` and `narrow` (a phone): the CSS shows one.
 */

type Roof = "tiles" | "gable" | "terrace";
type Paint = { roof: Roof; awning: string; door: string };
/** Each shop has its own roof and paint; two neighbours never the same. Full classes, for Tailwind. */
const HOUSES: readonly Paint[] = [
  { roof: "tiles", awning: "fill-accent", door: "fill-accent-deep" },
  { roof: "gable", awning: "fill-sky", door: "fill-accent" },
  { roof: "terrace", awning: "fill-illustration-ochre", door: "fill-accent-deep" },
];

type Plan = { width: number; left: number; right: number; glass: readonly [number, number]; door: readonly [number, number]; shares: readonly number[] };
const WIDE: Plan = { width: 1000, left: 110, right: 890, glass: [140, 640], door: [708, 850], shares: [1, 0.86, 0.94] };
const NARROW: Plan = { width: 620, left: 30, right: 590, glass: [52, 404], door: [454, 566], shares: [1, 0.88] };
/** The heights, common to both: what stands where between the sky and the pavement. */
const HEIGHT = 702;
const Y = { eave: 196, sign: 212, signFoot: 284, awning: 294, awningFoot: 346, glass: 320, sill: 592, sillFoot: 640, arch: 314, step: 690, ground: GROUND } as const;

/** The tallest book in the window, in the drawing's measures. */
const BOOK = 207;

/** The pen keeps its width on the screen whatever the size of the drawing. */
const PEN = "[&_*]:[vector-effect:non-scaling-stroke] [stroke-linejoin:round] [stroke-linecap:round]";
const LINE = "stroke-accent-deep [stroke-width:1.4]";
/** The shop's own outline, a shade thicker: it stands out of the street. */
const OUTLINE = "[stroke-width:2]";
const DETAIL = "stroke-accent-deep/35 [stroke-width:0.9]";
/** A flat shadow: under the eave, the sign and the awning. */
const SHADE = "fill-accent-deep/10 stroke-none";
/** The light inside. */
const LIT = "fill-[color-mix(in_oklab,var(--color-illustration-ochre)_16%,var(--color-surface))]";

export function ShopFront({ shop, index }: { shop: ShopWindow; index: number }) {
  return (
    <div className="flex w-full items-end justify-center xl:justify-start [--begin:0.4s] [[data-settled]_&]:[--begin:0s]">
      <Drawing shop={shop} house={HOUSES[index % HOUSES.length]!} plan={WIDE} id={`${shop.slug}-w`} className="w-[min(84%,max(480px,calc((100svh-262px)*1.4245)))] max-desktop:hidden max-xl:w-[min(100%,max(520px,calc((100svh-370px)*1.4245)))]" />
      <Drawing shop={shop} house={HOUSES[index % HOUSES.length]!} plan={NARROW} id={`${shop.slug}-n`} className="w-[min(100%,max(247px,calc((100svh-420px)*0.883)))] desktop:hidden" />
    </div>
  );
}

/** Places a piece of the page over the drawing, in the drawing's own measures. */
function at(plan: Plan, [x1, x2]: readonly [number, number], y1: number, y2: number): CSSProperties {
  return { left: `${(x1 / plan.width) * 100}%`, width: `${((x2 - x1) / plan.width) * 100}%`, top: `${(y1 / HEIGHT) * 100}%`, height: `${((y2 - y1) / HEIGHT) * 100}%` };
}

function Drawing({ shop, house, plan, id, className }: { shop: ShopWindow; house: Paint; plan: Plan; id: string; className: string }) {
  const t = useTranslations("home.stores");
  const { slug, name, district, inStock, books } = shop;
  const shown = books.slice(0, plan.shares.length);
  const unit = 100 / plan.width;
  return (
    <div className={cn("relative shrink-0 [container-type:inline-size]", className)} style={{ aspectRatio: `${plan.width} / ${HEIGHT}` }}>
      <Sheet plan={plan}>
        <Street left={plan.left} right={plan.right} />
        <RoofOf kind={house.roof} plan={plan} />
        <House plan={plan} id={id} />
      </Sheet>
      <p style={{ ...at(plan, [plan.left + 30, plan.right - 30], Y.sign, Y.signFoot), fontSize: `clamp(20px, ${46 * unit}cqw, 54px)` }} className="absolute flex items-center justify-center font-serif leading-none text-accent-deep">
        <span className="truncate px-2 pb-[0.08em]">{name}</span>
      </p>

      <div style={at(plan, plan.glass, Y.glass, Y.sill)} className="absolute overflow-hidden">
        {shown.length > 0 ? (
          <ul aria-label={t("window", { shop: name })} className="absolute inset-0 isolate flex justify-evenly px-[1%]">
            {shown.map((book, place) => (
              <InWindow key={book.slug} book={book} height={BOOK * plan.shares[place]!} unit={unit} />
            ))}
          </ul>
        ) : (
          <p className="absolute inset-x-0 bottom-[18%] text-center text-muted">{t("count", { count: inStock })}</p>
        )}
        <Shutter id={id} />
      </div>
      <div aria-hidden="true" style={at(plan, plan.glass, Y.sill, Y.sillFoot)} className="absolute flex items-center justify-evenly px-[0.5%]">
        {shown.map((book, place) => (
          <Price key={book.slug} book={book} place={place} size={`clamp(17px, ${30 * unit}cqw, 34px)`} />
        ))}
      </div>

      <Door slug={slug} label={`${t("enterShop", { shop: name })}, ${district}`} house={house} plan={plan} word={t("door")} size={`clamp(16px, ${30 * unit}cqw, 34px)`} />
      <Sheet plan={plan} className="pointer-events-none z-20 origin-[50%_42%] motion-safe:animate-bs-unroll" style={{ animationDelay: "calc(var(--begin) - 0.2s)" }}>
        <Awning plan={plan} colour={house.awning} />
      </Sheet>
    </div>
  );
}

function Sheet({ plan, className, style, children }: { plan: Plan; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${plan.width} ${HEIGHT}`} style={style} className={cn("absolute inset-0 h-full w-full overflow-visible", PEN, className)}>
      {children}
    </svg>
  );
}

/** Rounds of tiles: three offset rows between the ridge and the eave, drawn as scallops that widen down the slope. */
function tiles(x1: number, x2: number, y: number, step: number) {
  const count = Math.round((x2 - x1) / step);
  const width = (x2 - x1) / count;
  return `M${x1} ${y}${`q${width / 2} 13 ${width} 0`.repeat(count)}`;
}

function RoofOf({ kind, plan }: { kind: Roof; plan: Plan }) {
  const { left, right } = plan;
  const middle = (left + right) / 2;
  if (kind === "tiles") {
    const [top, foot] = [64, Y.eave - 8];
    const slope = (y: number) => 74 * ((foot - y) / (foot - top));
    return (
      <g className={cn(LINE)}>
        {/* The chimney, then the slope and its tiles. */}
        <path d={`M${right - 196} ${top + 20}V22h50v${top - 2}z`} className="fill-surface" />
        <path d={`M${right - 204} 10h66v14h-66z`} className="fill-mist" />
        <path d={`M${left - 26} ${foot}L${left + 48} ${top}H${right - 48}L${right + 26} ${foot}z`} className={cn("fill-mist", OUTLINE)} />
        {/* The slope's shaded side, and the ridge. */}
        <path d={`M${right - 48} ${top}L${right + 26} ${foot}H${right - 92}L${right - 128} ${top}z`} className={SHADE} />
        <path d={`M${left + 42} ${top - 6}H${right - 42}v9H${left + 42}z`} className="fill-surface" />
        {[88, 112, 136, 160].map((y) => (
          <path key={y} d={tiles(left - 26 + slope(y), right + 26 - slope(y), y, 30)} className={cn("fill-none", DETAIL)} />
        ))}
        {/* A dormer in the middle of the slope. */}
        <path d={`M${middle - 46} ${foot - 12}V112L${middle} 70l46 42v${foot - 124}z`} className="fill-surface" />
        <path d={`M${middle - 62} 124L${middle} 66l62 58`} className="fill-none" />
        <path d={`M${middle - 24} ${foot - 22}v-46h48v46z`} className={LIT} />
        <path d={`M${middle} ${foot - 22}v-46M${middle - 24} ${foot - 45}h48`} className={DETAIL} />
      </g>
    );
  }
  if (kind === "gable") {
    return (
      <g className={LINE}>
        <path d={`M${left} ${Y.eave}V138h${(right - left) * 0.16}c26 0 30-22 46-44C${middle - 96} 58 ${middle - 56} 34 ${middle} 34S${middle + 96} 58 ${right - (right - left) * 0.16 - 46} 94c16 22 20 44 46 44H${right}V${Y.eave}z`} className={cn("fill-surface", OUTLINE)} />
        <path d={`M${left + 14} 152h${(right - left) * 0.16 - 8}c30 0 38-24 54-46C${middle - 88} 70 ${middle - 52} 50 ${middle} 50S${middle + 88} 70 ${right - (right - left) * 0.16 - 60} 106c16 22 24 46 54 46H${right - 14}`} className={cn("fill-none", DETAIL)} />
        <circle cx={middle} cy="118" r="44" className="fill-mist" />
        <circle cx={middle} cy="118" r="35" className={LIT} />
        <path d={`M${middle - 35} 118h70M${middle} 83v70`} className={DETAIL} />
        <path d={`M${left - 6} 138v-16h28v16zM${right + 6} 138v-16h-28v16z`} className="fill-mist" />
      </g>
    );
  }
  const posts = Math.round((right - left - 40) / 26);
  const pitch = (right - left - 40) / posts;
  return (
    <g className={LINE}>
      {/* A terrace: two plants in their boxes behind the balustrade. */}
      {[left + 120, right - 130].map((x) => (
        <path key={x} d={`M${x} 132c-4-26-22-40-40-42 4 22 18 36 40 42c-10-32-4-56 8-74 12 22 12 48-8 74c6-26 24-40 44-42-4 24-20 38-44 42z`} className="fill-mist" />
      ))}
      <path d={`M${left} ${Y.eave}v-76h20v76M${right} ${Y.eave}v-76h-20v76`} className="fill-surface" />
      <path d={`M${left + 20} 132H${right - 20}V${Y.eave}H${left + 20}z`} className="fill-surface" />
      <path d={Array.from({ length: posts - 1 }, (_, post) => `M${left + 20 + pitch * (post + 1)} 144V${Y.eave}`).join("")} className={DETAIL} />
      <path d={`M${left + 20} 144H${right - 20}`} />
      <path d={`M${left - 6} 120v-12h32v12zM${right + 6} 120v-12h-32v12z`} className="fill-mist" />
    </g>
  );
}

/** One length of shelf, as `[width, height]` in the drawing's measures: a zero height is a gap. */
const SPINES = [[13, 46], [10, 40], [15, 50], [11, 44], [12, 48], [17, 38], [9, 50], [20, 0], [14, 44], [10, 52], [15, 40], [11, 48], [16, 45], [24, 0], [12, 50], [15, 42], [10, 46]] as const;

const TINTS = ["fill-surface", "fill-sky/60", "fill-surface", "fill-illustration-ochre/35", "fill-mist"] as const;

/** Shelves against the back wall, a board every 74 units from `y` on, and the spines on them, paler than the books for sale. */
function Shelves({ from, to, y, rows = 3 }: { from: number; to: number; y: number; rows?: number }) {
  const spines = TINTS.map(() => "");
  let boards = "";
  for (let row = 0; row < rows; row++) {
    const foot = y + row * 74;
    boards += `M${from} ${foot}H${to}v5H${from}z`;
    let x = from + 7;
    for (let place = row * 5; x + 18 < to; place++) {
      const [width, height] = SPINES[place % SPINES.length]!;
      if (height > 0) spines[(place * 3 + row) % TINTS.length] += `M${x} ${foot}v${-height}h${width}v${height}z`;
      x += width;
    }
  }
  return (
    <g className={DETAIL}>
      {spines.map((path, tint) => (
        <path key={tint} d={path} className={TINTS[tint]} />
      ))}
      <path d={boards} className="fill-surface" />
    </g>
  );
}

/** A door's arch: a half circle on two uprights, `inset` from its edges. */
function arch(x1: number, x2: number, top: number, foot: number, inset = 0) {
  const radius = (x2 - x1) / 2;
  return `M${x1 + inset} ${foot}V${top + radius}a${radius - inset} ${radius - inset} 0 0 1 ${2 * (radius - inset)} 0V${foot}z`;
}

function House({ plan, id }: { plan: Plan; id: string }) {
  const { left, right, glass, door, shares } = plan;
  // Each hangs between two books.
  const lamps = Array.from({ length: shares.length - 1 }, (_, lamp) => (lamp + 1) / shares.length).map((share) => glass[0] + (glass[1] - glass[0]) * share);
  return (
    <g className={LINE}>
      <path d={`M${left} ${Y.eave}H${right}V${Y.ground}H${left}z`} className={cn("fill-surface", OUTLINE)} />
      {/* The cornice and its shadow, then the sign's board. */}
      <path d={`M${left} ${Y.eave + 4}H${right}v9H${left}z`} className={SHADE} />
      <path d={`M${left - 16} ${Y.eave - 8}H${right + 16}v12H${left - 16}z`} className={cn("fill-mist", OUTLINE)} />
      <path d={`M${left + 18} ${Y.sign}H${right - 18}V${Y.signFoot}H${left + 18}z`} className="fill-surface" />
      <path d={`M${left + 26} ${Y.sign + 7}H${right - 26}V${Y.signFoot - 7}H${left + 26}z`} className={cn("fill-none", DETAIL)} />

      {/* The room behind the glass: the back wall, its shelves, two lamps. */}
      <clipPath id={`room-${id}`}>
        <path d={`M${glass[0]} ${Y.glass}H${glass[1]}V${Y.sill}H${glass[0]}z`} />
      </clipPath>
      <path d={`M${glass[0]} ${Y.glass}H${glass[1]}V${Y.sill}H${glass[0]}z`} className={LIT} />
      <g clipPath={`url(#room-${id})`}>
        <Shelves from={glass[0]} to={glass[1]} y={424} rows={1} />
        {lamps.map((x) => (
          <g key={x}>
            <path d={`M${x} ${Y.glass}v60`} />
            <path d={`M${x - 24} 398c2-14 12-20 24-20s22 6 24 20z`} className="fill-surface" />
          </g>
        ))}
      </g>
      <path d={`M${glass[0] - 8} ${Y.glass}V${Y.sill}M${glass[1] + 8} ${Y.glass}V${Y.sill}M${glass[0]} ${Y.glass}V${Y.sill}M${glass[1]} ${Y.glass}V${Y.sill}`} />
      {/* The sill carries the prices; under it, the wall's panel. */}
      <path d={`M${glass[0] - 16} ${Y.sill}H${glass[1] + 16}V${Y.sillFoot}H${glass[0] - 16}z`} className="fill-paper" />
      <path d={`M${glass[0] - 8} ${Y.sillFoot}H${glass[1] + 8}v8H${glass[0] - 8}z`} className={SHADE} />
      <path d={`M${glass[0]} ${Y.sillFoot + 16}H${glass[1]}V${Y.ground - 11}H${glass[0]}z`} className={cn("fill-none", DETAIL)} />

      {/* The doorway: a stone arch, and behind the door the lit shop, its shelves and its floor. */}
      <clipPath id={`way-${id}`}>
        <path d={arch(door[0], door[1], Y.arch, Y.step)} />
      </clipPath>
      <path d={arch(door[0] - 13, door[1] + 13, Y.arch - 13, Y.step)} className="fill-mist" />
      <path d={arch(door[0], door[1], Y.arch, Y.step)} className={LIT} />
      <g clipPath={`url(#way-${id})`}>
        <Shelves from={door[0]} to={door[1]} y={470} rows={2} />
        <path d={`M${door[0]} ${Y.step}L${door[0] + 24} 612H${door[1] - 24}L${door[1]} ${Y.step}z`} className={cn("fill-surface", DETAIL)} />
      </g>
      <path d={`M${door[0] - 22} ${Y.step}H${door[1] + 22}V${Y.ground}H${door[0] - 22}z`} className="fill-mist" />
      {right - door[1] > 36 && <Planter x={right - 30} width={44} height={62} />}
    </g>
  );
}

/** The awning leans out over the street: its stripes widen down to a scalloped edge. */
function Awning({ plan, colour }: { plan: Plan; colour: string }) {
  // Over the window alone: the door keeps its whole arch.
  const [from, to] = [plan.left, plan.glass[1] + 20];
  const [head, foot] = [[from + 14, to - 10], [from - 12, to + 8]] as const;
  const count = Math.round((foot[1] - foot[0]) / 50);
  const top = (place: number) => head[0] + ((head[1] - head[0]) * place) / count;
  const low = (place: number) => foot[0] + ((foot[1] - foot[0]) * place) / count;
  const scallop = (foot[1] - foot[0]) / count / 2;
  return (
    <g className={LINE}>
      {/* Its shade on the window, the books and the door. */}
      <path d={`M${from + 1} ${Y.awningFoot - 4}H${to - 4}v42H${from + 1}z`} className={SHADE} />
      {Array.from({ length: count }, (_, stripe) => (
        <path
          key={stripe}
          d={`M${top(stripe)} ${Y.awning}H${top(stripe + 1)}L${low(stripe + 1)} ${Y.awningFoot}a${scallop} 20 0 0 1 ${-2 * scallop} 0z`}
          className={stripe % 2 === 0 ? colour : "fill-surface"}
        />
      ))}
      {/* The valance's own shade, and the rail the canvas rolls on. */}
      <path d={`M${foot[0]} ${Y.awningFoot}H${foot[1]}`} className={DETAIL} />
      <path d={`M${head[0] - 6} ${Y.awning - 7}H${head[1] + 6}v9H${head[0] - 6}z`} className="fill-mist" />
    </g>
  );
}

/** The iron shutter in front of the glass: down while the shop is not yet on the screen, it goes up when one arrives. At rest it is rolled up, out of sight. */
function Shutter({ id }: { id: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 border-b-2 border-accent-deep [transform:translateY(-101%)] motion-safe:animate-bs-shutter" style={{ animationDelay: "var(--begin)" }}>
      <svg className="block h-full w-full">
        <defs>
          <pattern id={`shutter-${id}`} width="40" height="14" patternUnits="userSpaceOnUse">
            <rect width="40" height="14" className="fill-surface" />
            <path d="M0 13.5H40" className="stroke-line-strong" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#shutter-${id})`} />
      </svg>
    </div>
  );
}

function InWindow({ book, height, unit }: { book: WindowBook; height: number; unit: number }) {
  const format = useFormat();
  const lift = "transition-[translate] duration-300 ease-(--ease-spring) motion-safe:group-hover/book:-translate-y-2";
  return (
    <li className="flex h-full min-w-0 flex-1 items-end justify-center">
      <Link href={bookHref(book.slug)} aria-label={`${book.title}, ${book.author}, ${format.price(book.priceXaf)}`} style={{ height: `${(height / (Y.sill - Y.glass)) * 100}%` }} className={cn("group/book block rounded-sm no-underline", focusRing)}>
        {book.cover ? (
          <img src={book.cover} alt="" loading="lazy" className={cn("block aspect-[auto_2/3] h-full w-auto max-w-none rounded-l-cover-spine rounded-r-cover bg-mist shadow-cover", lift)} />
        ) : (
          <span style={{ "--cover": `${height * unit}cqw` } as CSSProperties} className={cn("block aspect-[2/3] h-full", lift)}>
            <BookCover title={book.title} author={book.author} className={coverPlace} />
          </span>
        )}
      </Link>
    </li>
  );
}

/** A book's price on the sill, right under it; the book's own link says it to a screen reader. */
function Price({ book, place, size }: { book: WindowBook; place: number; size: string }) {
  const format = useFormat();
  return (
    <span className="flex flex-1 justify-center">
      <span style={{ animationDelay: `calc(var(--begin) + ${0.35 + place * 0.1}s)`, fontSize: size }} className="origin-top font-serif leading-none whitespace-nowrap text-ink motion-safe:animate-bs-swing">
        {format.price(book.priceXaf)}
      </span>
    </span>
  );
}

/**
 * The way in is the door itself: an arch of glass in a slim painted frame, a brass handle, and the word on the pane. Under
 * the mouse or the keyboard it swings into the shop, and one sees the shelves and the floor behind.
 */
function Door({ slug, label, word, house, plan, size }: { slug: string; label: string; word: string; house: Paint; plan: Plan; size: string }) {
  const width = plan.door[1] - plan.door[0];
  const height = Y.step - Y.arch;
  const spring = width / 2;
  const open = "motion-safe:group-hover/door:[transform:perspective(1200px)_rotateY(48deg)] motion-safe:group-focus-visible/door:[transform:perspective(1200px)_rotateY(48deg)]";
  return (
    <Link href={storeHref(slug)} aria-label={label} style={at(plan, plan.door, Y.arch, Y.step)} className={cn("group/door absolute z-10 block rounded-t-full no-underline", focusRing)}>
      <span className={cn("absolute inset-0 block origin-left transition-transform duration-700 ease-(--ease-spring)", open)}>
        <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className={cn("absolute inset-0 h-full w-full overflow-visible", PEN, LINE)}>
          <path d={arch(0, width, 0, height)} className={house.door} />
          {/* The fanlight, then the long pane, clear but for its two gleams. */}
          <path d={`M13 ${spring}a${spring - 13} ${spring - 13} 0 0 1 ${width - 26} 0z`} className={LIT} />
          <path d={`M${spring} ${spring}V13M${spring} ${spring}L${spring - (spring - 13) * 0.71} ${spring - (spring - 13) * 0.71}M${spring} ${spring}L${spring + (spring - 13) * 0.71} ${spring - (spring - 13) * 0.71}`} className="fill-none" />
          <path d={`M13 ${spring + 9}H${width - 13}V${height - 50}H13z`} className={LIT} />
          <path d={`M26 ${spring + 62}l28-40M26 ${spring + 82}l44-62`} className="fill-none stroke-surface [stroke-width:3]" />
          <path d={`M13 ${height - 38}H${width - 13}V${height - 13}H13z`} className="fill-none stroke-paper/45 [stroke-width:0.9]" />
          <path d={`M${width - 23} ${height * 0.53}v62`} className="[stroke-width:7]" />
          <path d={`M${width - 23} ${height * 0.53}v62`} className="stroke-illustration-ochre [stroke-width:4]" />
        </svg>
        <span style={{ top: `${((spring + 92) / height) * 100}%`, fontSize: size }} className="absolute inset-x-0 text-center font-serif leading-none text-accent-deep">
          {word}
        </span>
      </span>
    </Link>
  );
}
