"use client";

import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { routes } from "@/lib/navigation";

/**
 * The guichet's menu (board Admin-guichet), limited to what exists (story 03-04): « À traiter »
 * (the whole queue) and « Boutiques » (the queue on the shops' chip). Litiges, Catalogue and
 * Versements come with their epics. Hidden on a phone, as on the board: the chips filter there.
 */
export function AdminNavLinks({ label, todo, shops }: { label: string; todo: string; shops: string }) {
  const onShops = useSearchParams().get("kind") === "shops";
  const link = (current: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full px-1 text-[14px] text-ink-2 no-underline hover:text-ink",
      current && "font-semibold text-ink",
      focusRing,
    );
  return (
    <nav aria-label={label} className="ml-3 hidden gap-4.5 wide:flex">
      <Link href={routes.admin} aria-current={onShops ? undefined : "page"} className={link(!onShops)}>
        {todo}
      </Link>
      <Link href={`${routes.admin}?kind=shops`} aria-current={onShops ? "page" : undefined} className={link(onShops)}>
        {shops}
      </Link>
    </nav>
  );
}
