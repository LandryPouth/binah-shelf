import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/**
 * The fixed bar in frosted glass at the bottom of the screen (`.glass-panel` of
 * binah.css): buy, thumb search, pay. Keeps clear of the iPhone home indicator.
 * Pages that use it reserve its height at the bottom of their content.
 * `floating`: an island set above the tab bar (the book page's offers bar) wears the floating
 * glass (`.glass`, its outer hairline) like the tab bar under it, not the panel's inner rim
 * (story 16-04).
 * `data-bottom-bar`, whatever `data-slot` a page gives it: the shell's floating notices read it
 * and stay above the bar.
 */
export function GlassBar({ className, floating = false, ...props }: ComponentProps<"div"> & { floating?: boolean }) {
  return (
    <div
      data-slot="glass-bar"
      data-floating={floating || undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 px-4.5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]",
        floating ? "glass" : "glass-panel",
        className,
      )}
      {...props}
      data-bottom-bar=""
    />
  );
}
