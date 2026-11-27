import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/**
 * A horizontal scroll of covers (`.rail` of binah.css): snaps to each item, no
 * visible scrollbar. Give it an `aria-label`; its children are the items.
 */
export function Rail({ className, children, ...props }: ComponentProps<"div"> & { "aria-label": string }) {
  return (
    <div
      data-slot="rail"
      role="list"
      className={cn(
        "flex snap-x snap-mandatory gap-4 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden *:flex-none *:snap-start",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function RailItem({ className, ...props }: ComponentProps<"div">) {
  return <div role="listitem" className={className} {...props} />;
}
