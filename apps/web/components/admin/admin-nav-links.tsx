"use client";

import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { routes } from "@/lib/navigation";

/**
 * The guichet's menu (board Admin-guichet), limited to what exists: « À traiter » (the whole
 * queue) and « Boutiques » (story 03-04: the queue on the shops' chip). « Catalogue » went with
 * the book sheets' review (story 04-08); « Traduction », the owner's switch (story 12-05); Litiges
 * and Versements come with their epics. Hidden on
 * a phone, as on the board: the chips filter there.
 */
export function AdminNavLinks({ label, todo, shops, translation }: { label: string; todo: string; shops: string; translation: string }) {
  const kind = useSearchParams().get("kind");
  const onTranslation = usePathname().endsWith(routes.adminTranslation);
  const current = onTranslation ? "translation" : kind === "shops" ? kind : "all";
  const link = (on: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full px-1 text-[14px] text-ink-2 no-underline hover:text-ink",
      on && "font-semibold text-ink",
      focusRing,
    );
  const item = (value: typeof current, href: string, text: string) => (
    <Link href={href} aria-current={current === value ? "page" : undefined} className={link(current === value)}>
      {text}
    </Link>
  );
  return (
    <nav aria-label={label} className="ml-3 hidden gap-4.5 wide:flex">
      {item("all", routes.admin, todo)}
      {item("shops", `${routes.admin}?kind=shops`, shops)}
      {item("translation", routes.adminTranslation, translation)}
    </nav>
  );
}
