import { type ReactNode, useId } from "react";
import { cn } from "../lib/utils.ts";

/**
 * The icons of a phone's bars, drawn for Binah Shelf: an ink outline on a 24 px grid, round ends. In the top bar, the shelf
 * and the bag carry the waves of the logo, cut out of their shape and rising from its bottom-left corner as they do in the
 * logo's books: on their own page (`aria-current` on the `group/tab` around them), or once there is a book in the bag
 * (`full`). In the tab bar the waves are those of the standing book (`TabBar`).
 */
type TabIconProps = { className?: string; full?: boolean };

/** The logo's waves, the widest first: how far each goes, in the 24 px grid. */
const WAVES = ["fill-logo-wave-7", "fill-logo-wave-6", "fill-logo-wave-5"] as const;

function Waves({ shape, x, y, reach, full }: { shape: ReactNode; x: number; y: number; reach: number; full?: boolean }) {
  const id = `bs-tab-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <>
      <defs>
        <clipPath id={id}>{shape}</clipPath>
      </defs>
      <g clipPath={`url(#${id})`} stroke="none">
        <g
          data-waves=""
          className={cn(
            "motion-safe:transition-[scale] motion-safe:duration-500 motion-safe:ease-[cubic-bezier(.3,.8,.25,1)]",
            full ? "scale-100" : "scale-0 group-aria-[current]/tab:scale-100",
          )}
          style={{ transformOrigin: `${x}px ${y}px` }}
        >
          {WAVES.map((fill, index) => (
            <circle key={fill} className={fill} cx={x} cy={y} r={reach * (1 - index * 0.3)} />
          ))}
        </g>
      </g>
    </>
  );
}

function TabIcon({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("size-6.5", className)}>
      {children}
    </svg>
  );
}

const HOUSE = <path d="M4 10.5 10.7 4.7a2 2 0 0 1 2.6 0L20 10.5V18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18Z" />;
/** Home: the house, its door. */
export const HomeTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    {HOUSE}
    <path d="M9.75 20.5v-4a2.25 2.25 0 0 1 4.5 0v4" />
  </TabIcon>
);

const LENS = <circle cx="10.5" cy="10.5" r="6.75" />;
export const SearchTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    {LENS}
    <path d="m15.5 15.5 4.75 4.75" />
  </TabIcon>
);

/** The bookshops: an awning over a door, as on the home. */
export const StoresTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    <path d="M5 12v6a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-6" />
    <path d="M6.3 3.75h11.4a1 1 0 0 1 .9.6L21 9.3a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0l2.4-4.95a1 1 0 0 1 .9-.6Z" />
    <path d="M12.75 20.5v-4.25h3.25v4.25" />
  </TabIcon>
);

const BUST = "M4.5 20.5V20a7.5 7.5 0 0 1 15 0v.5";
export const MeTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    <path d={`${BUST}Z`} />
    <circle cx="12" cy="7.5" r="3.75" />
  </TabIcon>
);

const SPINES = (
  <>
    <rect x="5.8" y="6.3" width="4.2" height="14.2" rx="1" transform="rotate(-12 5.8 20.5)" />
    <rect x="10.4" y="4.5" width="4.2" height="16" rx="1" />
    <rect x="16.1" y="8" width="4.2" height="12.5" rx="1" />
  </>
);
/** « Mon étagère »: the three books of the logo. */
export const ShelfTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    <Waves shape={SPINES} x={5.8} y={20.5} reach={17} />
    {SPINES}
  </TabIcon>
);

const BAG = <path d="M5.6 8h12.8a1 1 0 0 1 1 1.1l-1 9.2a2.5 2.5 0 0 1-2.5 2.2H8.1a2.5 2.5 0 0 1-2.5-2.2l-1-9.2a1 1 0 0 1 1-1.1Z" />;
/** The bag; `full` once a book is in it. */
export const BagTabIcon = ({ className, full }: TabIconProps) => (
  <TabIcon className={className}>
    <Waves shape={BAG} x={5} y={20.5} reach={14} full={full} />
    {BAG}
    <path d="M8.75 10.75V6.75a3.25 3.25 0 0 1 6.5 0v4" />
  </TabIcon>
);

/** Back to the top: the current tab, once its page is far down. */
export const TopTabIcon = ({ className }: TabIconProps) => (
  <TabIcon className={className}>
    <path d="M12 19.5v-13M6.5 11.5 12 6l5.5 5.5" />
  </TabIcon>
);
