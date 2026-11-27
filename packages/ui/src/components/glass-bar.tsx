import type { ComponentProps } from "react";
import { cn } from "../lib/utils.ts";

/**
 * The fixed bar in frosted glass at the bottom of the screen (`.glass-panel` of
 * binah.css): buy, thumb search, pay. Keeps clear of the iPhone home indicator.
 * Pages that use it reserve its height at the bottom of their content.
 */
export function GlassBar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="glass-bar"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 bg-surface/82 px-4.5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-raised backdrop-blur-[18px] backdrop-saturate-150",
        className,
      )}
      {...props}
    />
  );
}
