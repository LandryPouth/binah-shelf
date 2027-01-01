/*
 * The street around a drawn bookshop, in two planes: the houses next door, pale and plain, and the few things on the pavement
 * (a palm, a bicycle, a lamp, a planter). One pen, flat tones, and air between them: the shop is the subject.
 * Measures are those of the shop's drawing (`shop-front.tsx`): the ground at `GROUND`, one unit for about one pixel.
 */

export const GROUND = 700;

/** The pen, by plane: the nearer, the darker and the thicker. */
const NEAR = "stroke-accent-deep/75 [stroke-width:1.25]";
const NEXT = "stroke-line-strong [stroke-width:1.1]";
const NEXT_DETAIL = "stroke-line-strong/70 [stroke-width:0.9]";

/** Leaves and paper: the sky blue, paler, and opaque so that nothing shows through. */
const LEAF = "fill-[color-mix(in_oklab,var(--color-sky)_58%,var(--color-surface))]";

type HouseShape = { x: number; width: number; top: number; roof: "flat" | "pitched" | "stepped"; windows: "plain" | "shutters" | "arched"; columns: number };

/** Next door on the right, from the shop's wall on; and on the left, from the wall back. Set out by hand. */
const ON_RIGHT: readonly HouseShape[] = [
  { x: 0, width: 168, top: 318, roof: "flat", windows: "shutters", columns: 2 },
  { x: 168, width: 196, top: 262, roof: "pitched", windows: "plain", columns: 3 },
  { x: 364, width: 150, top: 352, roof: "stepped", windows: "arched", columns: 2 },
  { x: 514, width: 210, top: 288, roof: "flat", windows: "shutters", columns: 3 },
  { x: 724, width: 180, top: 330, roof: "pitched", windows: "plain", columns: 2 },
];
const ON_LEFT: readonly HouseShape[] = [
  { x: -172, width: 172, top: 366, roof: "pitched", windows: "arched", columns: 2 },
  { x: -352, width: 180, top: 300, roof: "flat", windows: "shutters", columns: 2 },
  { x: -520, width: 168, top: 340, roof: "stepped", windows: "plain", columns: 2 },
  { x: -730, width: 210, top: 276, roof: "pitched", windows: "shutters", columns: 3 },
];

function windowPath(x: number, y: number, kind: HouseShape["windows"]) {
  if (kind === "arched") return `M${x} ${y + 46}V${y + 13}a14 14 0 0 1 28 0v33z`;
  const pane = `M${x} ${y}h28v46h-28z`;
  return kind === "shutters" ? `${pane}M${x - 13} ${y - 1}h11v48h-11zM${x + 30} ${y - 1}h11v48h-11z` : pane;
}

/** A house next door: its roof, a cornice, rows of windows, perhaps a balcony, and its door. */
function Neighbour({ x, width, top, roof, windows, columns }: HouseShape) {
  const gap = width / columns;
  const rows = Math.floor((GROUND - 128 - (top + 34)) / 84) + 1;
  const at = (column: number) => x + gap * (column + 0.5) - 14;
  return (
    <g className={NEXT}>
      {roof === "pitched" && (
        <>
          <path d={`M${x + width * 0.68} ${top - 30}v-34h22v52`} className="fill-paper" />
          <path d={`M${x - 8} ${top}L${x + 26} ${top - 54}H${x + width - 26}L${x + width + 8} ${top}z`} className="fill-mist/60" />
          <path d={`M${x + 4} ${top - 18}H${x + width - 4}M${x + 15} ${top - 36}H${x + width - 15}`} className={NEXT_DETAIL} />
        </>
      )}
      {roof === "stepped" && <path d={`M${x} ${top}v-20h${width * 0.24}v-22h${width * 0.52}v22h${width * 0.24}v20`} className="fill-paper" />}
      <path d={`M${x} ${top}H${x + width}V${GROUND}H${x}z`} className="fill-paper" />
      <path d={`M${x - 5} ${top - 5}H${x + width + 5}v10H${x - 5}z`} className="fill-mist/60" />
      {Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, column) => <path key={`${row}-${column}`} d={windowPath(at(column), top + 34 + row * 84, windows)} className={`fill-surface ${NEXT_DETAIL}`} />),
      )}
      {/* The ground floor: a band, a window and the door. */}
      <path d={`M${x} ${GROUND - 92}H${x + width}`} className={NEXT_DETAIL} />
      <path d={`M${x + gap * 0.5 - 17} ${GROUND}v-70h34v70`} className={`fill-surface ${NEXT_DETAIL}`} />
      <path d={`M${x + gap * 1.1} ${GROUND - 70}H${x + width - 16}v42H${x + gap * 1.1}z`} className={`fill-surface ${NEXT_DETAIL}`} />
    </g>
  );
}

/** One frond: out from the crown to its tip and back, a leaf folded on its own rib. */
const frond = (x: number, y: number, dx: number, dy: number, rise: number) =>
  `M${x} ${y}Q${x + dx * 0.5} ${y + dy * 0.5 - rise} ${x + dx} ${y + dy}Q${x + dx * 0.42} ${y + dy * 0.5 - rise * 0.38} ${x} ${y}z`;

/** A palm beside the shop: this is a street of Douala or Yaoundé. */
function Palm({ x, top }: { x: number; top: number }) {
  const rings = Array.from({ length: 9 }, (_, ring) => {
    const y = top + 50 + ring * 48;
    return `M${x - 5} ${y}q6 5 12 0`;
  }).join("");
  return (
    <g className={NEAR}>
      <path d={`M${x - 9} ${GROUND}C${x - 2} ${GROUND - 160} ${x - 8} ${top + 130} ${x - 4} ${top}h9C${x + 2} ${top + 130} ${x + 7} ${GROUND - 160} ${x + 9} ${GROUND}z`} className="fill-surface" />
      <path d={rings} className="fill-none stroke-accent-deep/35" />
      {/* The fronds behind, then those in front. */}
      <path d={frond(x, top, -62, -46, 34) + frond(x, top, 58, -50, 32) + `M${x} ${top}Q${x + 2} ${top - 52} ${x + 30} ${top - 84}Q${x + 26} ${top - 40} ${x} ${top}z`} className="fill-mist" />
      <path d={frond(x, top, -96, 14, 52) + frond(x, top, 92, 10, 52) + frond(x, top, -74, 62, 54) + frond(x, top, 70, 58, 54)} className={LEAF} />
      <path d={`M${x - 7} ${top + 6}a6 6 0 1 0 0.1 0M${x + 7} ${top + 8}a6 6 0 1 0 0.1 0`} className="fill-illustration-ochre/70" />
    </g>
  );
}

/** A planter on the pavement: a box of boards, a round bush. */
export function Planter({ x, width, height }: { x: number; width: number; height: number }) {
  const top = GROUND - height * 0.42;
  const bush = height * 0.62;
  return (
    <g className={NEAR}>
      <path d={`M${x + width * 0.08} ${top}c-${width * 0.16}-${bush * 0.36} ${width * 0.02}-${bush * 0.62} ${width * 0.18}-${bush * 0.58}c${width * 0.04}-${bush * 0.5} ${width * 0.42}-${bush * 0.5} ${width * 0.46} 0c${width * 0.18}-${bush * 0.06} ${width * 0.34} ${bush * 0.24} ${width * 0.2} ${bush * 0.58}z`} className={LEAF} />
      <path d={`M${x + width * 0.3} ${top - bush * 0.3}q${width * 0.06} ${bush * 0.1} ${width * 0.14} ${bush * 0.06}M${x + width * 0.58} ${top - bush * 0.52}q${width * 0.07} ${bush * 0.1} ${width * 0.15} ${bush * 0.04}`} className="fill-none stroke-accent-deep/40" />
      <path d={`M${x} ${top}h${width}l-${width * 0.08} ${GROUND - top}h-${width * 0.84}z`} className="fill-surface" />
      <path d={`M${x + width * 0.03} ${top + (GROUND - top) * 0.34}h${width * 0.94}`} className="fill-none stroke-accent-deep/40" />
    </g>
  );
}

/** A town bicycle on its stand, a crate of books behind the saddle. */
function Bicycle({ x }: { x: number }) {
  const [back, front, y] = [x + 31, x + 125, GROUND - 31];
  const spokes = (cx: number) => `M${cx - 27} ${y}h54M${cx} ${y - 27}v54M${cx - 19} ${y - 19}l38 38M${cx + 19} ${y - 19}l-38 38`;
  return (
    <g className={NEAR}>
      <path d={spokes(back) + spokes(front)} className="fill-none stroke-accent-deep/25" />
      {[back, front].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={y} r="30" className="fill-none" />
          <circle cx={cx} cy={y} r="26.5" className="fill-none stroke-accent-deep/40" />
          <circle cx={cx} cy={y} r="3" className="fill-surface" />
        </g>
      ))}
      {/* The frame, in the one warm colour of the street. */}
      <path d={`M${back} ${y}L${x + 50} ${y - 46}L${x + 112} ${y - 42}L${x + 74} ${y}zM${x + 74} ${y}L${x + 47} ${y - 58}M${x + 109} ${y - 60}L${front} ${y}`} className="fill-none stroke-illustration-ochre [stroke-width:3.5]" />
      <circle cx={x + 74} cy={y} r="7" className="fill-surface" />
      <path d={`M${x + 74} ${y}l8 12h-6M${x + 74} ${y}l-8-12`} className="fill-none" />
      <path d={`M${x + 34} ${y - 60}c8-5 18-5 28 0c-8 5-20 5-28 0z`} className="fill-accent-deep" />
      <path d={`M${x + 109} ${y - 60}l-2-12c-8-4-14-2-18 2M${x + 107} ${y - 72}c8-2 12 0 14 5`} className="fill-none" />
      <path d={`M${x + 4} ${y - 68}v-22h9v22M${x + 13} ${y - 68}v-27h8v27M${x + 21} ${y - 68}v-20h7v20`} className={LEAF} />
      <path d={`M${x - 2} ${y - 72}h34v30h-34zM${x - 2} ${y - 57}h34M${x + 6} ${y - 42}l8 10`} className="fill-surface" />
    </g>
  );
}

/** A street lamp: its base, its post, a lantern. */
function Lamp({ x }: { x: number }) {
  return (
    <g className={NEAR}>
      <path d={`M${x - 3} ${GROUND - 12}V404h6V${GROUND - 12}z`} className="fill-surface" />
      <path d={`M${x - 11} ${GROUND}l3-26h16l3 26zM${x - 7} 430h14M${x - 7} 436h14M${x - 14} 404h28`} className="fill-surface" />
      <path d={`M${x - 11} 404l-7-44h36l-7 44z`} className="fill-illustration-ochre/35" />
      <path d={`M${x} 360v44M${x - 22} 360h44l-14-15h-16zM${x} 345v-9`} className="fill-surface" />
    </g>
  );
}

/** Everything behind and beside the shop, whose walls are at `left` and `right`. */
export function Street({ left, right }: { left: number; right: number }) {
  return (
    <>
      {/* Beside the names, on a wide screen, the street stops short of them. */}
      <g className="xl:hidden">
        {ON_LEFT.map((house) => (
          <Neighbour key={house.x} {...house} x={left + house.x} />
        ))}
      </g>
      {ON_RIGHT.map((house) => (
        <Neighbour key={house.x} {...house} x={right + house.x} />
      ))}
      {/* The shop's shadow on the house next door. */}
      <path d={`M${right} 236L${right + 44} 280V${GROUND}H${right}z`} className="fill-accent-deep/8" />
      <Palm x={left - 62} top={208} />
      <Lamp x={right + 226} />
      <Bicycle x={right + 54} />
    </>
  );
}
