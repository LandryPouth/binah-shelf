"use client";

import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { type AdminNavItem, currentAdminTab } from "@/lib/admin-nav";

/**
 * The guichet's menu (board Admin-guichet), a list of tabs limited to what exists: « À traiter »
 * (the whole queue), « Boutiques » (story 03-04: the queue on the shops' chip), « Idées » with its
 * unread count (story 10-01), « Traduction », the owner's switch (story 12-05), and « Journal »
 * (story 10-02); « Argent » (story 08-16) is the owner’s fees and withdrawals. `inline` sits in the bar from
 * 1160 px, where the ten tabs and the account’s name fit on one line (story 08-12, review P3-1; measured again
 * by story 08-16); `strip`, below, is the same links on a row of their own under the bar, which scrolls
 * sideways when it must: without it a phone could not move between the desk's pages.
 */
export function AdminNavLinks({ label, items, variant = "inline" }: { label: string; items: readonly AdminNavItem[]; variant?: "inline" | "strip" }) {
  const current = currentAdminTab(items, usePathname(), useSearchParams().get("kind"));
  const currentLink = useRef<HTMLAnchorElement | null>(null);
  // On the strip, the current tab is brought into view when it changes, never on a mere re-render (a
  // swipe stays where the reader left it): « Journal », the last, sits past a phone's edge (story 10-02).
  useEffect(() => {
    if (variant === "strip") currentLink.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [current, variant]);
  const links = items.map((item) => {
    const on = item.key === current;
    return (
      <Link
        key={item.key}
        href={item.href}
        aria-current={on ? "page" : undefined}
        ref={on ? currentLink : undefined}
        className={cn(
          "inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-[14px] whitespace-nowrap text-ink-2 no-underline hover:text-ink",
          variant === "strip" && "shrink-0",
          on && "font-semibold text-ink",
          focusRing,
        )}
      >
        {item.label}
        {item.count ? " " : null}
        {item.count ? (
          <span data-slot="tab-count" className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11.5px] font-semibold text-paper tabular-nums">
            <span aria-hidden="true">{item.count}</span>
            <span className="sr-only">({item.countLabel ?? item.count})</span>
          </span>
        ) : null}
      </Link>
    );
  });
  if (variant === "strip")
    return (
      <nav aria-label={label} className="min-[1160px]:hidden">
        <ScrollArea orientation="horizontal" className="w-full" viewportClassName="px-[18px]">
          <div className="flex gap-4.5">{links}</div>
        </ScrollArea>
      </nav>
    );
  return (
    <nav aria-label={label} className="ml-3 hidden gap-4.5 min-[1160px]:flex">
      {links}
    </nav>
  );
}
