"use client";

import type { MyListing, StockHistoryLine } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { Skeleton } from "@binah/ui/components/skeleton";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { routes } from "@/lib/navigation";
import { appendPage, fetchHistory, LATEST_LINES, signed, whenOf } from "@/lib/stock-history";
import { useStockRevision } from "./stock-correction";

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
 * the lists again). Outside it, « Mes livres » has no stock tools: no history, titles open the edit view.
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

type Lines = { status: "loading" | "ready" | "failed"; items: StockHistoryLine[]; next: string | null; loadingMore: boolean };
const LOADING: Lines = { status: "loading", items: [], next: null, loadingMore: false };

/**
 * The lines of the shop (`listingId` null) or of one copy, from the first page; read again each time
 * the page saves a correction. `more` loads the next page; `retry` the first one again.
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

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void fetchHistory(listingId, null).then((outcome) => {
      if (!live) return;
      if (outcome.ok) setLines({ status: "ready", items: outcome.page.items, next: outcome.page.next, loadingMore: false });
      else if (outcome.signedOut) routerRef.current.refresh();
      else setLines({ ...LOADING, status: "failed" });
    });
    return () => {
      live = false;
    };
  }, [listingId, enabled, revision, attempt]);

  const more = useCallback(async () => {
    if (!lines.next || lines.loadingMore) return;
    setLines((current) => ({ ...current, loadingMore: true }));
    const outcome = await fetchHistory(listingId, lines.next);
    if (outcome.ok) setLines((current) => ({ status: "ready", items: appendPage(current.items, outcome.page.items), next: outcome.page.next, loadingMore: false }));
    else {
      setLines((current) => ({ ...current, loadingMore: false }));
      if (outcome.signedOut) routerRef.current.refresh();
    }
  }, [lines.next, lines.loadingMore, listingId]);

  return { lines, more, retry: () => setAttempt((n) => n + 1) };
}

const sectionTitle = "text-[12px] font-semibold tracking-[0.1em] text-muted uppercase";

/** One `.mv` line: time, then the book (in the shop's list) and the change, the cause under; the quantity after on the right. */
function MovementLine({ line, title }: { line: StockHistoryLine; title?: string | null }) {
  const t = useTranslations("stockHistory");
  const when = whenOf(line.createdAt);
  const typeKey = `types.${line.type}` as const;
  // A type with its own word (a hold: « réservé », story 05-02) shows it instead of a signed number.
  const change = t.has(`${typeKey}.change`) ? t(`types.${line.type}.change`) : signed(line.delta);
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
  if (lines.status === "failed")
    return (
      <p className="py-3 text-[13.5px] text-ink-2">
        {t("failed")}{" "}
        <Button type="button" variant="link" onClick={retry} className="h-11 px-1 text-[13.5px] text-accent">
          {t("retry")}
        </Button>
      </p>
    );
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

/** « Derniers mouvements » under « Corriger un stock » (wide screens): its 5 latest lines and « Voir tout ». */
export function LatestMovements() {
  const t = useTranslations("stockHistory");
  const history = useStockHistory();
  const { lines, retry } = useHistoryLines(null, history !== null);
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

/** The row's title: opens its history where the page has one, its edit view otherwise (« Mes livres » of 04-06). */
export function BookTitle({ listing, className }: { listing: MyListing; className: string }) {
  const t = useTranslations("stockHistory");
  const tBooks = useTranslations("myBooks");
  const history = useStockHistory();
  const title = listing.book.title;
  if (!history)
    return (
      <Link href={`${routes.sellerBooks}/${listing.id}`} aria-label={tBooks("edit", { title })} className={cn(className, focusRing)}>
        {title}
      </Link>
    );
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
          {lines.status === "ready" && lines.next ? (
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
