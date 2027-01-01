"use client";

import type { ShelfCopy } from "@binah/openapi-client";
import { coverStyle } from "@binah/ui/components/book-cover";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { HeartButton } from "@/components/catalog/keep-heart";
import { ListingCard } from "@/components/catalog/listing-card";
import { useFormat } from "@/lib/format";
import { eyebrowClass, sectionTitleClass } from "@/components/home/section-head";
import { routes } from "@/lib/navigation";
import { listingHref } from "@/lib/search";
import { useOverlays } from "@/lib/overlays";
import { seeDrops, type ShelfError, spineHeight } from "@/lib/shelf";
import { forgetSettled, keptState, useShelfSyncVersion, want } from "@/lib/shelf-sync";
import { LinkOrSearch } from "@/components/search/search-drawer-trigger";

/** The spines drawn on the decorative row: more would only be clipped by its width. */
const SPINES_MAX = 40;

/**
 * « Mon étagère » (boards Favoris, Favoris-mobile; story 06-06): the reader's first name and
 * count, the title and its sentence (the alerts it sends, story 11-06), the row of
 * spines, then the kept copies: a grid on desktop, a list on a phone, each opening its page,
 * a sold-out one dimmed with « Plus en stock », a withdrawn one with « Plus disponible » and no
 * link (story 04-06). The heart on each (« Retirer « titre » de mon
 * étagère ») takes it off at once, said aloud, the keyboard moving to the next heart; a
 * refused request puts it back in its place, with an error toast (a session gone opens the
 * sign-in, back to `/shelf`). The last one taken off leaves the empty state, focused on its
 * title. The list is the server's (`initial`, new after every `router.refresh()`), less the
 * copies the copy's sync (`lib/shelf-sync.ts`) says are off: the same source as the book
 * page's heart, so the order always comes from the server and a refusal puts a copy back where
 * the server has it. A copy whose price dropped shows its old price struck through and « Prix en
 * baisse » (story 11-06) for this visit: the page tells the API they were seen once shown.
 */
export function ShelfView({ userId, firstName, items: initial }: { userId: string; firstName: string; items: ShelfCopy[] }) {
  const format = useFormat();
  const t = useTranslations("shelf");
  const router = useRouter();
  const { openModal } = useOverlays();
  // Re-rendered whenever a copy turns; every copy listed is kept on the server, so it shows
  // unless a removal is on its way or done.
  useShelfSyncVersion();
  // The drops as this visit first read them: a later `router.refresh()` (a heart taken off) reads
  // them already seen, and the badge stays until the reader comes back (review 11-06 round 2).
  // A copy the visit had not listed yet shows what the server says.
  const [visitDrops] = useState(() => new Map(initial.map((copy) => [copy.listingId, copy.priceDropFromXaf])));
  const items = initial
    .filter((copy) => keptState(userId, copy.listingId, true))
    .map((copy) => (visitDrops.has(copy.listingId) ? { ...copy, priceDropFromXaf: visitDrops.get(copy.listingId) ?? null } : copy));
  const [announcement, setAnnouncement] = useState("");
  /** Where the keyboard goes once a copy has left: the next heart, else the previous, else the list's heading. */
  const focusNext = useRef<string | null>(null);
  const hearts = useRef(new Map<string, HTMLButtonElement>());
  const heading = useRef<HTMLHeadingElement>(null);
  const empty = useRef<HTMLDivElement>(null);

  // The drops shown on this visit are seen: they are gone at the next one (story 11-06). Only
  // those: a drop that comes after this page was read is shown next time.
  // (`ListingCard` shows a drop on a copy in stock, under its old price.)
  const shownDrops = items
    .flatMap((copy) => (copy.inStock && !copy.withdrawn && copy.priceDropFromXaf !== null && copy.priceDropFromXaf > copy.priceXaf ? [copy.listingId] : []))
    .join(",");
  useEffect(() => {
    if (shownDrops) void seeDrops(shownDrops.split(","));
  }, [shownDrops]);

  useEffect(() => {
    const listed = new Set(initial.map((copy) => copy.listingId));
    forgetSettled(userId, (id) => listed.has(id));
  }, [userId, initial]);

  // What a refusal does, as of the latest render; `null` once the shelf is left (a toast only then).
  const onRefused = useRef<((error: ShelfError) => void) | null>(null);
  useEffect(() => {
    onRefused.current = (error) => {
      setAnnouncement("");
      if (error === "signedOut") openModal("login", { next: routes.shelf });
      else toast.error(t(`errors.${error}`));
    };
    return () => {
      onRefused.current = null;
    };
  });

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

  function remove(copy: ShelfCopy) {
    const at = items.findIndex((item) => item.listingId === copy.listingId);
    const neighbour = items[at + 1] ?? items[at - 1];
    focusNext.current = neighbour?.listingId ?? "";
    setAnnouncement(t("removed", { title: format.copyTitle(copy.book.title, copy.language) }));
    want(userId, copy.listingId, false, true, {
      refused: (error) => (onRefused.current ?? ((e: ShelfError) => toast.error(t(`errors.${e}`))))(error),
      changed: () => router.refresh(),
    });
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
                <ListingCard item={item} language={item.language} soldOut={!item.inStock} withdrawn={item.withdrawn} droppedFromXaf={item.priceDropFromXaf} actionSpace />
                <HeartButton
                  ref={(button) => {
                    if (button) hearts.current.set(item.listingId, button);
                    else hearts.current.delete(item.listingId);
                  }}
                  filled
                  label={t("removeNamed", { title: format.copyTitle(item.book.title, item.language) })}
                  onClick={() => remove(item)}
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
        const spine = cn(
          "flex w-[34px] flex-none items-center justify-center rounded-t-cover no-underline ring-[1.5px] ring-ink/55 ring-inset desktop:w-[46px]",
          look.surface,
          look.text,
          !item.inStock && "opacity-55 grayscale",
        );
        const style = { height: `${spineHeight(index) * 100}%` };
        const label = (
          <span className="max-h-[88%] rotate-180 overflow-hidden text-[9.5px] font-semibold tracking-[0.12em] whitespace-nowrap uppercase [writing-mode:vertical-rl] desktop:text-[11.5px]">
            {item.book.title}
          </span>
        );
        // A withdrawn copy (story 04-06) has no page to open.
        if (item.withdrawn)
          return (
            <span key={item.listingId} style={style} className={spine}>
              {label}
            </span>
          );
        return (
          <Link
            key={item.listingId}
            href={listingHref(item.book.slug, item.listingId)}
            tabIndex={-1}
            style={style}
            className={cn(spine, "motion-safe:transition-transform motion-safe:duration-250 motion-safe:hover:-translate-y-3.5")}
          >
            {label}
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
      linkAs={LinkOrSearch}
      level={1}
      art="empty"
      label={t("label")}
      title={t("title")}
      description={t("description")}
      actions={[{ href: routes.search, label: t("action"), variant: "ink" }]}
    />
  );
}
