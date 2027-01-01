import { cn } from "@binah/ui/lib/utils";

/*
 * What lies behind the books of the home, drawn in line like the hero's shelf, from one edge of the screen to
 * the other, so that nothing floats on an empty page (owner, 01/01/2027). Quiet on purpose: no colour,
 * hidden from screen readers.
 */

/** Books left on the table, around the ones for sale; those at the edges run out of the screen. Full classes, for Tailwind. */
const LEFT_ABOUT = [
  "-left-[5vw] top-[5%] h-[30svh] rotate-[14deg] max-desktop:hidden",
  "left-[9vw] top-[9%] h-[22svh] -rotate-[9deg] max-desktop:hidden",
  "-left-[3vw] bottom-[6%] h-[33svh] -rotate-[12deg]",
  "left-[13vw] -bottom-[16%] h-[30svh] rotate-[8deg]",
  "left-[30vw] -bottom-[20%] h-[27svh] -rotate-[5deg] max-desktop:hidden",
  "-right-[4vw] top-[3%] h-[31svh] -rotate-[13deg] max-desktop:hidden",
  "right-[10vw] top-[8%] h-[21svh] rotate-[10deg] max-desktop:hidden",
  "-right-[4vw] bottom-[8%] h-[32svh] rotate-[11deg]",
  "right-[12vw] -bottom-[17%] h-[31svh] -rotate-[7deg]",
  "right-[30vw] -bottom-[20%] h-[26svh] rotate-[6deg] max-desktop:hidden",
] as const;

export function TableDrawing() {
  return (
    <div aria-hidden="true" data-slot="table-drawing" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* The fallen pile pushes them apart. */}
      <div style={{ animationDelay: "0.4s" }} className="absolute inset-0 motion-safe:animate-bs-pushed">
        {LEFT_ABOUT.map((place, index) => (
          <span key={place} className={cn("absolute block aspect-[2/3] rounded-l-cover-spine rounded-r-cover bg-surface ring-1 ring-line-strong/70 ring-inset", place)}>
            <span className="absolute inset-y-0 left-[7%] border-l border-line-strong/70" />
            <span className={cn("absolute inset-x-[20%] border-t border-line-strong/70", index % 2 ? "top-[18%]" : "top-[24%]")} />
            <span className={cn("absolute left-[20%] border-t border-line-strong/70", index % 2 ? "top-[24%] right-[45%]" : "top-[30%] right-[32%]")} />
          </span>
        ))}
      </div>
    </div>
  );
}
