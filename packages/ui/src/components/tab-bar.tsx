import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Signet, countPillClass, signetLabelClass } from "./signet.tsx";

/**
 * The thumb tab bar of the mobile boards (`Tabbar` for readers, `SellerTabbar` for
 * sellers, "signet" version of 27/11): five items, the current one marked
 * `aria-current="page"` with the signet and a serif italic label, an optional count
 * pill in the accent. Fixed at the bottom above the safe area, hidden from 701 px
 * where the top bar carries the navigation. Readers and sellers share it.
 */
export type TabBarItem = {
  key: string;
  href: string;
  label: string;
  icon: ReactNode;
  /** Shown as an accent pill when above 0. */
  count?: number;
  /** Read after the label when `count` is shown, e.g. ", 2 livres". */
  countLabel?: string;
};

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
        "fixed inset-x-3.5 bottom-[calc(14px+env(safe-area-inset-bottom))] z-40 flex h-[68px] items-stretch px-1.5",
        "rounded-dialog bg-surface/62 ring-1 ring-line/70 backdrop-blur-xl backdrop-saturate-150",
        "desktop:hidden",
      )}
    >
      {items.map((item) => {
        const on = item.key === active;
        const counted = Boolean(item.count && item.count > 0);
        return (
          <A
            key={item.key}
            href={item.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "relative inline-flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-medium no-underline",
              on ? "text-ink" : "text-muted",
            )}
          >
            {on ? <Signet size="tab" /> : null}
            <span className="relative inline-grid">
              {item.icon}
              {counted ? (
                <span aria-hidden="true" data-count="" className={cn(countPillClass, "absolute -top-1.5 left-[13px]")}>
                  {item.count}
                </span>
              ) : null}
            </span>
            <span className={signetLabelClass(on, "tab")}>
              {item.label}
              {counted && item.countLabel ? <span className="sr-only">{item.countLabel}</span> : null}
            </span>
          </A>
        );
      })}
    </nav>
  );
}
