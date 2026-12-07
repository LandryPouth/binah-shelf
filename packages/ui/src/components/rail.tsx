import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";
import { ScrollArea } from "./scroll-area.tsx";

/**
 * A horizontal scroll of covers (`.rail` of binah.css): a sideways ScrollArea that snaps to
 * each item, no native scrollbar. Give it an `aria-label`; its children are the items.
 * `className` places the strip (its margins); `viewportClassName` styles the scroll itself
 * (its padding and scroll padding).
 */
export function Rail({
  className,
  viewportClassName,
  children,
  ...props
}: ComponentProps<"div"> & { "aria-label": string; viewportClassName?: string }) {
  return (
    <ScrollArea orientation="horizontal" className={className} viewportClassName={cn("snap-x snap-mandatory", viewportClassName)}>
      <div data-slot="rail" role="list" className="flex gap-4 pb-0.5 *:flex-none *:snap-start" {...props}>
        {children}
      </div>
    </ScrollArea>
  );
}

export function RailItem({ className, ...props }: ComponentProps<"div">) {
  return <div role="listitem" className={className} {...props} />;
}
