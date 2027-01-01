import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";
import { SlideRow } from "./slide-row.tsx";

/**
 * A row of covers that slides sideways (`.rail` of binah.css, `SlideRow`). Give it an `aria-label`; its
 * children are the items. `className` places the row (its margins); `viewportClassName` styles its window.
 */
export function Rail({
  className,
  viewportClassName,
  children,
  edge,
  ...props
}: ComponentProps<"div"> & { "aria-label": string; viewportClassName?: string; edge?: ComponentProps<typeof SlideRow>["edge"] }) {
  return (
    <SlideRow edge={edge} className={className} viewportClassName={viewportClassName}>
      <div data-slot="rail" role="list" className="gap-4 pb-0.5" {...props}>
        {children}
      </div>
    </SlideRow>
  );
}

export function RailItem({ className, ...props }: ComponentProps<"div">) {
  return <div role="listitem" className={cn("min-w-0", className)} {...props} />;
}
