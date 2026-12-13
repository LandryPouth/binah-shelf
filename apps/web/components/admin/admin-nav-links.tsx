"use client";

import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { routes } from "@/lib/navigation";

/**
 * The guichet's menu (board Admin-guichet), limited to what exists: « À traiter » (the whole
 * queue) and « Boutiques » (story 03-04: the queue on the shops' chip). « Catalogue » went with
 * the book sheets' review (story 04-08); « Traduction », the owner's switch (story 12-05); Litiges
 * and Versements come with their epics. `inline` sits in the bar from 901 px; `strip`, below
 * 901 px, is the same links on a row of their own under the bar, which scrolls sideways when it
 * must: without it a phone could not move between the desk's pages.
 */
export function AdminNavLinks({
  label,
  todo,
  shops,
  translation,
  variant = "inline",
}: {
  label: string;
  todo: string;
  shops: string;
  translation: string;
  variant?: "inline" | "strip";
}) {
  const kind = useSearchParams().get("kind");
  const onTranslation = usePathname().endsWith(routes.adminTranslation);
  const current = onTranslation ? "translation" : kind === "shops" ? kind : "all";
  const link = (on: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full px-1 text-[14px] text-ink-2 no-underline hover:text-ink",
      variant === "strip" && "shrink-0 whitespace-nowrap",
      on && "font-semibold text-ink",
      focusRing,
    );
  const item = (value: typeof current, href: string, text: string) => (
    <Link href={href} aria-current={current === value ? "page" : undefined} className={link(current === value)}>
      {text}
    </Link>
  );
  const items = (
    <>
      {item("all", routes.admin, todo)}
      {item("shops", `${routes.admin}?kind=shops`, shops)}
      {item("translation", routes.adminTranslation, translation)}
    </>
  );
  if (variant === "strip")
    return (
      <nav aria-label={label} className="wide:hidden">
        <ScrollArea orientation="horizontal" className="w-full" viewportClassName="px-[18px]">
          <div className="flex gap-4.5">{items}</div>
        </ScrollArea>
      </nav>
    );
  return (
    <nav aria-label={label} className="ml-3 hidden gap-4.5 wide:flex">
      {items}
    </nav>
  );
}
