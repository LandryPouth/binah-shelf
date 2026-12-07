"use client";

import { createApiClient, type CopyResults, type SearchItem } from "@binah/openapi-client";
import { searchQueryText } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { InputGroupInput } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ListingCard } from "@/components/catalog/listing-card";
import { NO_SEARCH_FILTERS, shopCopies } from "@/lib/search";

/** How many copies « Afficher 20 livres de plus » adds (board Boutique); the search's pages hold 24. */
export const SHELF_STEP = 20;

/** The pause after the last keystroke before the shelf is searched. */
const TYPING_PAUSE_MS = 300;

type Loaded = { q: string | null; items: SearchItem[]; next: string | null; total: number };

const fromResults = (q: string | null, results: CopyResults): Loaded => ({ q, items: results.items, next: results.next, total: results.total });

/** The copies, each once: a copy can be on two pages when stock moves between them. */
const unique = (items: SearchItem[]) => [...new Map(items.map((item) => [item.listingId, item])).values()];

/**
 * « Le rayon » of a shop's page (story 03-05, board Boutique): its copies in stock, read from
 * the search's list of a shop's copies (`/v1/search/copies?store=`, story 04-10: one card per
 * copy here, while the search shows one card per book). The first page comes rendered by the server; 20 copies show, and « Afficher 20
 * livres de plus » shows the next ones, reading the search's following page (its `next`
 * cursor) when the loaded ones run out. « Chercher dans la boutique » runs the same search with
 * the reader's words, a pause after they stop typing (or at once on Entrée).
 */
export function StoreShelf({ slug, name, initial }: { slug: string; name: string; initial: CopyResults | null }) {
  const t = useTranslations("stores.page");
  const [typed, setTyped] = useState("");
  // `initial` null: the server could not read the shelf; « Réessayer » asks again from here.
  const [loaded, setLoaded] = useState<Loaded>(() => (initial ? fromResults(null, initial) : { q: null, items: [], next: null, total: 0 }));
  const [shown, setShown] = useState(SHELF_STEP);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<null | "search" | "more">(initial ? null : "search");
  const asked = useRef(0);
  // The words the shelf shows or is asking for: a change cancels the search on its way (a clear included).
  const wanted = useRef<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);
  const filters = { ...NO_SEARCH_FILTERS, store: slug };
  const client = () => createApiClient("/api");

  async function search(q: string | null) {
    const ask = ++asked.current;
    wanted.current = q;
    if (q === null && initial) {
      // The server's page again; a search still on its way is dropped (its `ask` is stale).
      setLoaded(fromResults(null, initial));
      setShown(SHELF_STEP);
      setFailed(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const results = await shopCopies(q, 1, client(), { filters });
      if (ask !== asked.current) return;
      setLoaded(fromResults(q, results));
      setShown(SHELF_STEP);
      setFailed(null);
    } catch {
      if (ask === asked.current) setFailed("search");
    } finally {
      if (ask === asked.current) setBusy(false);
    }
  }

  // The words, a pause after the last keystroke; a blank field is the whole shelf again.
  useEffect(() => {
    const q = searchQueryText(typed);
    if (q === wanted.current) return;
    const timer = setTimeout(() => void search(q), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
    // `search` is read when the pause ends, not followed.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  async function showMore() {
    const target = shown + SHELF_STEP;
    let { items, next } = loaded;
    const ask = asked.current;
    setBusy(true);
    try {
      while (unique(items).length < target && next !== null) {
        const page = await shopCopies(loaded.q, { after: next }, client(), { filters });
        if (ask !== asked.current) return;
        items = [...items, ...page.items];
        next = page.items.length > 0 ? page.next : null;
      }
      focusFrom.current = shown;
      setLoaded({ ...loaded, items, next });
      setShown(target);
      setFailed(null);
    } catch {
      if (ask === asked.current) setFailed("more");
    } finally {
      if (ask === asked.current) setBusy(false);
    }
  }

  const copies = unique(loaded.items);
  const visible = copies.slice(0, shown);
  // What remains: the copies loaded and not shown, or, with more pages to read, the search's total.
  const remaining = loaded.next === null ? copies.length - visible.length : Math.max(loaded.total - visible.length, 0);
  const more = Math.min(SHELF_STEP, remaining);

  // After « Afficher plus », the keyboard goes to the first new copy, never back to the page's start.
  useEffect(() => {
    if (focusFrom.current === null) return;
    const first = list.current?.children[focusFrom.current];
    focusFrom.current = null;
    first?.querySelector("a")?.focus();
  }, [shown]);

  return (
    <section aria-labelledby="store-shelf" className="pt-12 desktop:pt-[60px]">
      <div className="flex flex-col gap-4 desktop:flex-row desktop:items-end desktop:justify-between">
        <h2 id="store-shelf" className="font-serif text-[42px] leading-[0.95] font-normal tracking-[-0.02em] text-ink desktop:text-[clamp(42px,5.2vw,76px)]">
          {t("shelf")}
        </h2>
        <search className="desktop:min-w-[280px]">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void search(searchQueryText(typed));
            }}
            className="glass flex h-[46px] items-center gap-2.5 rounded-full bg-surface px-4"
          >
            <Search aria-hidden="true" size={17} strokeWidth={1.8} className="shrink-0 text-ink" />
            <Label htmlFor="store-search" className="sr-only">
              {t("searchLabel")}
            </Label>
            <InputGroupInput
              id="store-search"
              type="search"
              value={typed}
              maxLength={100}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={t("searchPlaceholder", { name })}
              className="h-auto min-w-0 appearance-none p-0 text-[14.5px] text-ink placeholder:text-muted md:text-[14.5px] [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
            />
          </form>
        </search>
      </div>

      {failed === "search" ? (
        <div role="alert" className="flex flex-col items-start gap-3 py-10">
          <p className="text-sm text-muted">{t("failed")}</p>
          <Button variant="outline" className="rounded-full" onClick={() => void search(searchQueryText(typed))}>
            {t("retry")}
          </Button>
        </div>
      ) : visible.length === 0 && loaded.q === null ? (
        // Counted in stock, yet the search has none to show (sold meanwhile): board Etats' empty shelf.
        <EmptyState art="empty" label={t("emptyLabel")} title={t("empty")} description={t("emptyDescription")} />
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-10">
          <output className="text-ink-2">{t("noMatch", { q: loaded.q ?? "" })}</output>
          <Button variant="outline" className="rounded-full" onClick={() => setTyped("")}>
            {t("clear")}
          </Button>
        </div>
      ) : (
        <ul
          ref={list}
          aria-label={t("results", { name })}
          aria-busy={busy}
          className={cn(
            "mt-4 divide-y divide-line transition-opacity desktop:mt-[30px] desktop:grid desktop:grid-cols-[repeat(auto-fill,minmax(176px,1fr))] desktop:gap-x-6 desktop:gap-y-10 desktop:divide-y-0",
            busy && "opacity-60",
          )}
        >
          {visible.map((item) => (
            <li key={item.listingId}>
              <ListingCard item={item} />
            </li>
          ))}
        </ul>
      )}

      {failed === "more" ? (
        <div role="alert" className="flex flex-col items-center gap-3 pt-10 text-center">
          <p className="text-sm text-muted">{t("failed")}</p>
        </div>
      ) : null}
      {more > 0 && failed !== "search" ? (
        <div className="flex justify-center pt-10">
          <Button variant="outline" className="h-12 rounded-full px-[22px]" aria-disabled={busy || undefined} onClick={() => !busy && void showMore()}>
            {busy ? t("loading") : failed === "more" ? t("retry") : t("more", { count: more })}
          </Button>
        </div>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {shown > SHELF_STEP ? t("loaded", { count: Math.min(SHELF_STEP, visible.length - (shown - SHELF_STEP)), shown: visible.length }) : ""}
      </p>
    </section>
  );
}
