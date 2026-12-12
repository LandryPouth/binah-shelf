"use client";

import type { MyListing, StockHistoryLine } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { Skeleton } from "@binah/ui/components/skeleton";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { routes } from "@/lib/navigation";
import { appendPage, fetchHistory, LATEST_LINES, signed, whenOf } from "@/lib/stock-history";
import { useIsWide, useStockRevision } from "./stock-correction";

/**
 * The stock history on « Mes livres » (story 05-03; boards Vendeur-stock and Vendeur-stock-mobile,
 * the `.mv` lines): « Derniers mouvements » under « Corriger un stock » in the side panel (its 5
 * latest lines and « Voir tout »), a « Derniers mouvements » link above the list where the panel is
 * hidden, and one book's history from its row's title. The full lists open in the one overlay (a
 * Drawer on a phone, the Dialog above), paged with « Afficher plus ». The API answers codes and the
 * copy's id; the title comes from « Mes livres », which lists every copy of the shop.
 */

/** What the overlay shows: the shop's movements, or one copy's. */
type Opened = { kind: "shop" } | { kind: "book"; listingId: string } | null;

type History = {
  titleOf: (listingId: string) => string | null;
  open: (opened: Exclude<Opened, null>) => void;
};

const HistoryContext = createContext<History | null>(null);

/**
 * The history of the page's copies, inside its `StockCorrectionProvider` (a saved correction reads
 * the lists again). The page always renders « Mes livres » inside it.
 */
export function StockHistoryProvider({ listings, children }: { listings: MyListing[]; children: ReactNode }) {
  const [opened, setOpened] = useState<Opened>(null);
  const titles = useMemo(() => new Map(listings.map((listing) => [listing.id, listing.book.title])), [listings]);
  const value = useMemo<History>(() => ({ titleOf: (id) => titles.get(id) ?? null, open: setOpened }), [titles]);
  return (
    <HistoryContext.Provider value={value}>
      {children}
      <HistoryOverlay opened={opened} onClose={() => setOpened(null)} titleOf={value.titleOf} />
    </HistoryContext.Provider>
  );
}

/** Whether the page has its stock history (the row's title opens it). */
export function useStockHistory(): History | null {
  return useContext(HistoryContext);
}

/**
 * `refused`: the API says the shop has no history to read (403, a shop never approved): no retry.
 * `moreFailed`: the last « Afficher plus » failed, its lines kept; `restart` when its cursor is no
 * longer valid (400), so « Réessayer » reads the list again from the start.
 */
type Lines = {
  status: "loading" | "ready" | "failed" | "refused";
  items: StockHistoryLine[];
  next: string | null;
  loadingMore: boolean;
  moreFailed: "retry" | "restart" | null;
};
const LOADING: Lines = { status: "loading", items: [], next: null, loadingMore: false, moreFailed: null };

/**
 * The lines of the shop (`listingId` null) or of one copy, from the first page; read again each time
 * the page saves a correction. `more` loads the next page; `retry` the first one again. Every read of
 * the first page (another list, the overlay closed, a correction, a retry) starts a new generation:
 * a next page asked for in an older one is dropped when it comes back (review P2-2).
 */
function useHistoryLines(listingId: string | null, enabled: boolean) {
  const router = useRouter();
  // Read through a ref: the effect below must run again for the list, never for a new router object.
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });
  const revision = useStockRevision();
  const [lines, setLines] = useState<Lines>(LOADING);
  const [attempt, setAttempt] = useState(0);

  const key = enabled ? (listingId ?? "shop") : null;
  const [shownKey, setShownKey] = useState<string | null>(null);
  // Another list, or the overlay closed: what was shown belongs to another list.
  if (shownKey !== key) {
    setShownKey(key);
    setLines(LOADING);
  }

  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    if (!enabled) return;
    let live = true;
    void fetchHistory(listingId, null).then((outcome) => {
      if (!live) return;
      if (outcome.ok) setLines({ status: "ready", items: outcome.page.items, next: outcome.page.next, loadingMore: false, moreFailed: null });
      else if (outcome.signedOut) routerRef.current.refresh();
      else setLines({ ...LOADING, status: outcome.refused ? "refused" : "failed" });
    });
    return () => {
      live = false;
    };
  }, [listingId, enabled, revision, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const more = useCallback(async () => {
    if (lines.moreFailed === "restart") return retry();
    if (!lines.next || lines.loadingMore) return;
    const asked = generation.current;
    setLines((current) => ({ ...current, loadingMore: true, moreFailed: null }));
    const outcome = await fetchHistory(listingId, lines.next);
    // Another list, the overlay closed or the list read again meanwhile: this page is not theirs.
    if (asked !== generation.current) return;
    if (outcome.ok) setLines((current) => ({ ...current, items: appendPage(current.items, outcome.page.items), next: outcome.page.next, loadingMore: false }));
    else if (outcome.signedOut) {
      setLines((current) => ({ ...current, loadingMore: false }));
      routerRef.current.refresh();
    } else setLines((current) => ({ ...current, loadingMore: false, moreFailed: outcome.badCursor ? "restart" : "retry" }));
  }, [lines.next, lines.loadingMore, lines.moreFailed, listingId, retry]);

  return { lines, more, retry };
}

const sectionTitle = "text-[12px] font-semibold tracking-[0.1em] text-muted uppercase";

/** One `.mv` line: time, then the book (in the shop's list) and the change, the cause under; the quantity after on the right. */
function MovementLine({ line, title }: { line: StockHistoryLine; title?: string | null }) {
  const t = useTranslations("stockHistory");
  const locale = useLocale();
  const when = whenOf(line.createdAt, new Date(), locale);
  const typeKey = `types.${line.type}` as const;
  // A type with its own word (a hold « réservé », its end « libéré », story 05-02) shows it, counted
  // from what it held (`heldDelta`), instead of a signed number; a sale keeps its signed number (board).
  const change = t.has(`${typeKey}.change`) ? t(`types.${line.type}.change`, { count: Math.abs(line.heldDelta) }) : signed(line.delta);
  const reason = line.reason ? t(`reasons.${line.reason}`) : t.has(`${typeKey}.cause`) ? t(`types.${line.type}.cause`) : t("other");
  const cause = line.reason && line.note ? `${reason} : ${line.note}` : reason;
  const author = line.author ? (line.author.deleted ? t("deletedAuthor") : line.author.name) : null;
  return (
    <li data-slot="movement" className="grid grid-cols-[62px_minmax(0,1fr)_auto] gap-3 border-b border-line py-3 text-[13.5px]">
      <time dateTime={line.createdAt} className="font-mono text-muted tabular-nums">
        {when.kind === "yesterday" ? t("yesterday") : when.text}
      </time>
      <span className="min-w-0">
        <span data-slot="movement-change" className="text-ink">
          {title !== undefined ? <b className="font-semibold">{title ?? t("unknownBook")}</b> : null}
          {title !== undefined && change ? " " : null}
          {change}
        </span>
        <span data-slot="movement-cause" className="block break-words text-muted">
          {author ? `${cause} · ${author}` : cause}
        </span>
      </span>
      <span data-slot="movement-after" className="font-mono text-ink tabular-nums">
        <span aria-hidden="true">{line.quantityAfter}</span>
        <span className="sr-only">{t("quantityAfter", { count: line.quantityAfter })}</span>
      </span>
    </li>
  );
}

/** « Les mouvements n’ont pas pu être chargés. Réessayer »: a first page or a next one that failed. */
function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("stockHistory");
  return (
    <p className="py-3 text-[13.5px] text-ink-2">
      {t("failed")}{" "}
      <Button type="button" variant="link" onClick={onRetry} className="h-11 px-1 text-[13.5px] text-accent">
        {t("retry")}
      </Button>
    </p>
  );
}

/** The lines, their loading and failed states; `title` names each line's book (the shop's list). */
function MovementList({ lines, retry, named, limit }: { lines: Lines; retry: () => void; named: boolean; limit?: number }) {
  const t = useTranslations("stockHistory");
  const history = useStockHistory();
  if (lines.status === "loading")
    return (
      <div aria-busy="true" className="flex flex-col gap-3 py-3">
        <span className="sr-only">{t("loading")}</span>
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-10 w-full rounded-check" />
        ))}
      </div>
    );
  if (lines.status === "failed") return <Failed onRetry={retry} />;
  // Nothing to read for this shop (403): said once, no « Réessayer » that would fail again.
  if (lines.status === "refused") return <p className="py-3 text-[13.5px] text-ink-2">{t("refused")}</p>;
  if (lines.items.length === 0) return <p className="py-3 text-[13.5px] text-muted">{t("empty")}</p>;
  const shown = limit ? lines.items.slice(0, limit) : lines.items;
  return (
    <ul aria-label={t("listLabel")}>
      {shown.map((line) => (
        <MovementLine key={line.id} line={line} title={named ? (history?.titleOf(line.listingId) ?? null) : undefined} />
      ))}
    </ul>
  );
}

/**
 * « Derniers mouvements » under « Corriger un stock » (wide screens): its 5 latest lines and « Voir tout ».
 * Read only where the side panel shows: on a phone the panel is hidden and the link above the list reads them.
 */
export function LatestMovements() {
  const t = useTranslations("stockHistory");
  const history = useStockHistory();
  const wide = useIsWide();
  const { lines, retry } = useHistoryLines(null, history !== null && wide);
  if (!history) return null;
  return (
    <section aria-labelledby="latest-movements-title" data-slot="latest-movements" className="mt-8">
      <h2 id="latest-movements-title" className={cn(sectionTitle, "mb-1")}>
        {t("title")}
      </h2>
      <MovementList lines={lines} retry={retry} named limit={LATEST_LINES} />
      {lines.status === "ready" && lines.items.length > 0 ? (
        <Button type="button" variant="link" onClick={() => history.open({ kind: "shop" })} className="mt-2 h-11 px-0 text-[14px] text-accent">
          {t("seeAll")}
        </Button>
      ) : null}
    </section>
  );
}

/** Where the side panel is hidden (below the wide layout): « Derniers mouvements » above the list opens them in the overlay. */
export function LatestMovementsLink() {
  const t = useTranslations("stockHistory");
  const history = useStockHistory();
  if (!history) return null;
  return (
    <Button
      type="button"
      variant="link"
      data-slot="latest-movements-link"
      onClick={() => history.open({ kind: "shop" })}
      className="mb-3 h-11 px-0 text-[14.5px] text-accent wide:hidden"
    >
      {t("title")}
    </Button>
  );
}

/**
 * The row's title: opens the book's history (story 05-03), whose footer « Modifier ce livre » leads
 * to the edit view. The page always has the history; outside it (a unit test of the bare list) the
 * title is plain text, never a way the page does not offer.
 */
export function BookTitle({ listing, className }: { listing: MyListing; className: string }) {
  const t = useTranslations("stockHistory");
  const history = useStockHistory();
  const title = listing.book.title;
  if (!history) return <span className={className}>{title}</span>;
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={t("open", { title })}
      onClick={() => history.open({ kind: "book", listingId: listing.id })}
      className={cn(className, "h-auto w-full justify-start rounded-sm border-0 p-0 text-left font-normal hover:bg-transparent")}
    >
      <span className="truncate">{title}</span>
    </Button>
  );
}

/** The full list: the shop's (« Derniers mouvements ») or one book's (its title), « Afficher plus » while older lines remain. */
function HistoryOverlay({ opened, onClose, titleOf }: { opened: Opened; onClose: () => void; titleOf: (id: string) => string | null }) {
  const t = useTranslations("stockHistory");
  const listingId = opened?.kind === "book" ? opened.listingId : null;
  const { lines, more, retry } = useHistoryLines(listingId, opened !== null);
  const title = opened?.kind === "book" ? (titleOf(opened.listingId) ?? t("unknownBook")) : t("title");
  return (
    <Overlay
      open={opened !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={opened?.kind === "book" ? t("bookDescription") : undefined}
      closeLabel={t("closeLabel")}
      wide
      footer={
        opened?.kind === "book" ? (
          <Button asChild variant="outline" className="h-12 rounded-full px-6 text-[15px]">
            <Link href={`${routes.sellerBooks}/${opened.listingId}`}>{t("edit")}</Link>
          </Button>
        ) : null
      }
    >
      {opened ? (
        <div data-slot="stock-history">
          <MovementList key={listingId ?? "shop"} lines={lines} retry={retry} named={opened.kind === "shop"} />
          {lines.status === "ready" && lines.moreFailed ? <Failed onRetry={() => void more()} /> : null}
          {lines.status === "ready" && lines.next && !lines.moreFailed ? (
            <Button
              type="button"
              variant="outline"
              disabled={lines.loadingMore}
              aria-busy={lines.loadingMore || undefined}
              onClick={() => void more()}
              className="mt-4 h-11 w-full rounded-full text-[14px]"
            >
              {lines.loadingMore ? t("loadingMore") : t("more")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Overlay>
  );
}
