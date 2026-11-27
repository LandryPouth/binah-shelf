import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";

/**
 * The thumb tab bar of the mobile boards (`Tabbar` for readers, `SellerTabbar` for
 * sellers): five items, the current one marked `aria-current="page"`, an optional
 * count badge. Fixed at the bottom above the safe area, hidden from 701 px where the
 * top bar carries the navigation. Readers and sellers share it: only the items differ.
 */
export type TabBarItem = { key: string; href: string; label: string; icon: ReactNode; badge?: number };

export type TabBarProps = {
  items: TabBarItem[];
  active?: string;
  /** Accessible name of the `<nav>`, e.g. "Navigation mobile". */
  label: string;
  linkAs?: LinkComponent;
};

export function TabBar({ items, active, label, linkAs: A = "a" }: TabBarProps) {
  return (
    <nav
      data-slot="tab-bar"
      aria-label={label}
      className={cn(
        "fixed inset-x-3.5 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 flex h-16 items-center justify-around",
        "rounded-dialog bg-surface/62 ring-1 ring-line/70 backdrop-blur-xl backdrop-saturate-150",
        "desktop:hidden",
      )}
    >
      {items.map((item) => {
        const on = item.key === active;
        return (
          <A
            key={item.key}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "relative inline-flex min-w-[52px] flex-col items-center gap-0.5 py-1.5 text-[10.5px] font-medium no-underline",
              on ? "text-ink" : "text-muted",
            )}
          >
            {item.icon}
            {item.badge ? (
              <span className="absolute top-0 right-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-surface">
                {item.badge}
              </span>
            ) : null}
            {item.label}
          </A>
        );
      })}
    </nav>
  );
}
