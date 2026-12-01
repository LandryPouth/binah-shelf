"use client";

import type { ShelfCopy } from "@binah/openapi-client";
import { coverStyle } from "@binah/ui/components/book-cover";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { HeartButton } from "@/components/catalog/keep-heart";
import { ListingCard } from "@/components/catalog/listing-card";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { routes } from "@/lib/navigation";
import { listingHref } from "@/lib/search";
import { setKept, spineHeight } from "@/lib/shelf";

/** The spines drawn on the decorative row: more would only be clipped by its width. */
const SPINES_MAX = 40;

/**
 * « Mon étagère » (boards Favoris, Favoris-mobile; story 06-06): the reader's first name and
 * count, the title and its one sentence (the alerts sentence waits for epic 11), the row of
 * spines, then the kept copies: a grid on desktop, a list on a phone, each opening its page,
 * a sold-out one dimmed with « Plus en stock ». The heart on each (« Retirer « titre » de mon
 * étagère ») takes it off at once, said aloud, the keyboard moving to the next heart; a
 * refused request puts it back in its place, with an error toast. The last one taken off
 * leaves the empty state, focused on its title.
 */
export function ShelfView({ firstName, items: initial }: { firstName: string; items: ShelfCopy[] }) {
  const t = useTranslations("shelf");
  const [items, setItems] = useState(initial);
  const [announcement, setAnnouncement] = useState("");
  /** Where the keyboard goes once a copy has left: the next heart, else the previous, else the list's heading. */
  const focusNext = useRef<string | null>(null);
  const hearts = useRef(new Map<string, HTMLButtonElement>());
  const heading = useRef<HTMLHeadingElement>(null);
  const empty = useRef<HTMLDivElement>(null);
  /** The page's order (newest first): a copy put back after a refusal takes its own place again. */
  const rank = useMemo(() => new Map(initial.map((copy, index) => [copy.listingId, index])), [initial]);

  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    if (items.length === 0) {
      const title = empty.current?.querySelector("h1");
      title?.setAttribute("tabindex", "-1");
      title?.focus();
    } else (hearts.current.get(target) ?? heading.current)?.focus();
  }, [items]);

  async function remove(copy: ShelfCopy) {
    const at = items.findIndex((item) => item.listingId === copy.listingId);
    const neighbour = items[at + 1] ?? items[at - 1];
    setItems((list) => list.filter((item) => item.listingId !== copy.listingId));
    focusNext.current = neighbour?.listingId ?? "";
    setAnnouncement(t("removed", { title: copy.book.title }));
    const outcome = await setKept(copy.listingId, false);
    if (outcome.ok) return;
    setItems((list) =>
      list.some((item) => item.listingId === copy.listingId)
        ? list
        : [...list, copy].sort((a, b) => rank.get(a.listingId)! - rank.get(b.listingId)!),
    );
    setAnnouncement("");
    toast.error(t(`errors.${outcome.error}`));
  }

  // One live region, outside both branches: it stays mounted when the last copy leaves, so that
  // removal is said too (a region inserted already holding its text is often not read).
  return (
    <>
      <output className="sr-only">{announcement}</output>
      {items.length === 0 ? (
        <div ref={empty}>
          <EmptyShelf />
        </div>
      ) : (
        <div data-slot="shelf">
          <header className="pb-5 desktop:pb-[30px]">
            <p className={eyebrowClass}>{t("eyebrow", { name: firstName, count: items.length })}</p>
            <h1 className={cn("mt-3 text-ink", sectionTitleClass)}>{t("title")}</h1>
            <p className="mt-3.5 max-w-[560px] text-base text-ink-2">{t("lead")}</p>
          </header>

          <Spines items={items} />

          <div className="mt-9 border-b border-line">
            <h2 ref={heading} tabIndex={-1} className="-mb-px inline-block border-b-2 border-ink px-3.5 py-3 text-sm font-medium text-ink outline-none">
              {t("books", { count: items.length })}
            </h2>
          </div>
          <ul
            aria-label={t("title")}
            className="divide-y divide-line desktop:mt-[30px] desktop:grid desktop:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] desktop:gap-x-[22px] desktop:gap-y-7 desktop:divide-y-0"
          >
            {items.map((item) => (
              <li key={item.listingId} className="relative">
                <ListingCard item={item} soldOut={!item.inStock} actionSpace />
                <HeartButton
                  ref={(button) => {
                    if (button) hearts.current.set(item.listingId, button);
                    else hearts.current.delete(item.listingId);
                  }}
                  filled
                  label={t("removeNamed", { title: item.book.title })}
                  onClick={() => void remove(item)}
                  className="absolute top-1/2 right-0 -translate-y-1/2 desktop:top-2.5 desktop:right-2.5 desktop:translate-y-0"
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/**
 * The board's `.myshelf`: the kept books seen from their spines, in their generated cover's
 * colours, standing on a dark shelf. Decorative (each book is in the list below): hidden from
 * assistive technologies and out of the tab order, but a pointer can still open a book.
 */
function Spines({ items }: { items: ShelfCopy[] }) {
  return (
    <div
      aria-hidden="true"
      data-slot="shelf-spines"
      className="flex h-[180px] items-end gap-1 overflow-hidden border-b-[10px] border-ink px-2.5 desktop:h-[250px] desktop:gap-1.5"
    >
      {items.slice(0, SPINES_MAX).map((item, index) => {
        const look = coverStyle(item.book.title);
        return (
          <Link
            key={item.listingId}
            href={listingHref(item.book.slug, item.listingId)}
            tabIndex={-1}
            style={{ height: `${spineHeight(index) * 100}%` }}
            className={cn(
              "flex w-[34px] flex-none items-center justify-center rounded-t-cover no-underline ring-[1.5px] ring-ink/55 ring-inset desktop:w-[46px]",
              "motion-safe:transition-transform motion-safe:duration-250 motion-safe:hover:-translate-y-3.5",
              look.surface,
              look.text,
              !item.inStock && "opacity-55 grayscale",
            )}
          >
            <span className="max-h-[88%] rotate-180 overflow-hidden text-[9.5px] font-semibold tracking-[0.12em] whitespace-nowrap uppercase [writing-mode:vertical-rl] desktop:text-[11.5px]">
              {item.book.title}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** An empty shelf (board Etats): outlined spines filling the page, and « Chercher un livre ». */
export function EmptyShelf() {
  const t = useTranslations("shelf.empty");
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      art="empty"
      label={t("label")}
      title={t("title")}
      description={t("description")}
      actions={[{ href: routes.search, label: t("action"), variant: "ink" }]}
    />
  );
}
