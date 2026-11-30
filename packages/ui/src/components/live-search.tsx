"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { useKeyboardInset } from "../hooks/use-keyboard-open.ts";
import { focusRing } from "../lib/focus.ts";
import type { LinkComponent } from "../lib/link.ts";
import { cn } from "../lib/utils.ts";
import { BookCover } from "./book-cover.tsx";
import { Popover as PopoverPrimitive } from "radix-ui";
import { Popover, PopoverAnchor } from "./popover.tsx";

/**
 * The live search of story 06-05 (boards Recherche-live, Recherche-live-mobile): results
 * while the reader types in a search field.
 *
 * - Desktop (> 700 px): a wide dropdown under the field (a `Popover`): « Livres » rows,
 *   « Auteur » rows beside them, and the foot « Voir les N résultats pour « q » » with the
 *   « Entrée ↵ » hint.
 * - Mobile (≤ 700 px): the results sit in a drawer between the field and the keyboard
 *   (visual viewport), « Voir les N résultats » as its foot button. The drawer is not modal:
 *   the field keeps the focus and the keyboard stays up while the reader types.
 *
 * The field is an ARIA combobox: ↑/↓ move through the rows (`aria-activedescendant`, the
 * focus stays in the field), Enter opens the active row or, with none, submits the form
 * (the full results), Escape closes and keeps the text, a click outside closes. The number
 * of results is announced once per answer (`aria-live="polite"`).
 *
 * Requests: `source.fetch` is called `delay` ms after the last key, the request in flight is
 * aborted as soon as a new key comes (at most one at a time, only the last answer is drawn),
 * and nothing is asked while `source.read` says the text is too short. A failed request
 * shows nothing; Enter still submits. While a new answer is on its way the previous one
 * stays, dimmed, never a spinner over an empty box.
 *
 * packages/ui knows neither the API nor the router: the app passes `source`.
 */
export type LiveSearchBook = {
  id: string;
  href: string;
  title: string;
  author: string;
  /** « Mongo Beti · chez Page 237 ». */
  byline: string;
  /** « 2 000 FCFA ». */
  price: string;
  condition: string;
  /** The seller's photo of the copy; without one, the generated cover. */
  photo?: string | null;
};

export type LiveSearchAuthor = {
  id: string;
  href: string;
  name: string;
  initials: string;
  /** « 9 livres · 5 libraires ». */
  meta: string;
};

export type LiveSearchAnswer = { query: string; total: number; books: LiveSearchBook[]; authors: LiveSearchAuthor[] };

export type LiveSearchLabels = {
  /** Accessible name of the list: « Résultats pour « mongo » ». */
  list: (query: string) => string;
  books: string;
  authors: (count: number) => string;
  /** Desktop foot: « Voir les 37 résultats pour « mongo » ». */
  seeAll: (total: number, query: string) => string;
  /** Mobile foot button: « Voir les 37 résultats ». */
  seeAllShort: (total: number) => string;
  /** « Entrée ↵ ». */
  enterHint: string;
  /** « Aucun livre pour « q » ». */
  empty: (query: string) => string;
  /** The link that empties the field when nothing is found. */
  clear: string;
  /** Read once per answer: « 37 résultats pour « mongo » ». */
  announce: (total: number, query: string) => string;
};

export type LiveSearchSource = {
  /** The query to ask about for what is typed, or null when too short or out of bounds (nothing is sent). */
  read: (text: string) => string | null;
  fetch: (query: string, signal: AbortSignal) => Promise<LiveSearchAnswer>;
  /** The full results' address for a query. */
  resultsHref: (query: string) => string;
  /** Opens an address in the app (the router), for Enter on a row. */
  navigate: (href: string) => void;
  /** The reader asked for the full results of `query` (Enter, the magnifier, « Voir les N résultats »). */
  onSearch?: (query: string) => void;
  labels: LiveSearchLabels;
  linkAs?: LinkComponent;
  /** Milliseconds after the last key before asking; 200 by default. */
  delay?: number;
};

/** What the field's own elements receive: spread `input` on the `<input>`, `onSubmit` on its form. */
export type LiveSearchField = {
  input: {
    ref: (node: HTMLInputElement | null) => void;
    role: "combobox";
    "aria-expanded": boolean;
    "aria-controls": string | undefined;
    "aria-autocomplete": "list";
    "aria-activedescendant": string | undefined;
    autoComplete: "off";
    onInput: (event: FormEvent<HTMLInputElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
    onFocus: () => void;
    onBlur: (event: FocusEvent<HTMLInputElement>) => void;
  };
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** Close the results (the field was folded, emptied by a button…). */
  close: () => void;
};

export const LIVE_SEARCH_DELAY_MS = 200;

/**
 * The answer for `query` (null: ask nothing). Asked `delay` ms after the last change; a
 * change aborts the request in flight at once, so at most one is in flight and an older
 * answer never replaces a newer one. A failed request gives no answer. `pending`: the
 * answer shown is not yet the one for `query`.
 */
export function useLiveAnswer(
  query: string | null,
  fetcher: LiveSearchSource["fetch"],
  delay = LIVE_SEARCH_DELAY_MS,
): { answer: LiveSearchAnswer | null; pending: boolean } {
  const [answer, setAnswer] = useState<LiveSearchAnswer | null>(null);
  const [pending, setPending] = useState(false);
  const latest = useRef(fetcher);
  useEffect(() => {
    latest.current = fetcher;
  }, [fetcher]);
  useEffect(() => {
    if (query === null) {
      setAnswer(null);
      setPending(false);
      return;
    }
    const controller = new AbortController();
    setPending(true);
    const timer = setTimeout(() => {
      latest.current(query, controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          setAnswer(next);
          setPending(false);
        },
        () => {
          if (controller.signal.aborted) return;
          setAnswer(null);
          setPending(false);
        },
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, delay]);
  return { answer, pending };
}

type Option = { id: string; href: string; kind: "book" | "author"; search?: string };

export type LiveSearchProps = {
  source: LiveSearchSource;
  /** Where the desktop dropdown lines up with the field. */
  align?: "start" | "center";
  /** Renders the field's form (one element: the dropdown is anchored to it). */
  children: (field: LiveSearchField) => ReactElement;
};

export function LiveSearch({ source, align = "center", children }: LiveSearchProps) {
  const desktop = useIsDesktop();
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const input = useRef<HTMLInputElement | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const query = source.read(text);
  const { answer, pending } = useLiveAnswer(query, source.fetch, source.delay);
  const open = focused && !dismissed && query !== null && answer !== null;
  const stale = pending || (answer !== null && answer.query !== query);

  // Mobile shows the board's « Livres » only; desktop adds the authors beside them.
  const options: Option[] = answer
    ? [
        ...answer.books.map((book) => ({ id: book.id, href: book.href, kind: "book" as const })),
        ...(desktop ? answer.authors.map((author) => ({ id: author.id, href: author.href, kind: "author" as const, search: author.name })) : []),
      ]
    : [];
  const activeOption = open && active >= 0 ? options[active] : undefined;

  // A new answer starts again from the field.
  useEffect(() => setActive(-1), [answer]);

  const close = useCallback(() => {
    setDismissed(true);
    setActive(-1);
  }, []);

  const go = (option: Option) => {
    if (option.search) source.onSearch?.(option.search);
    close();
    source.navigate(option.href);
  };

  const field: LiveSearchField = {
    input: {
      ref: (node) => {
        input.current = node;
        anchor.current = node?.form ?? node;
      },
      role: "combobox",
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-autocomplete": "list",
      "aria-activedescendant": activeOption ? optionId(active) : undefined,
      autoComplete: "off",
      onInput: (event) => {
        setText(event.currentTarget.value);
        setDismissed(false);
      },
      onKeyDown: (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (answer === null || query === null) return;
          event.preventDefault();
          if (!open) {
            setDismissed(false);
            return;
          }
          const count = options.length;
          if (count === 0) return;
          // From the field (-1) down to the first row, past the last back to the field.
          setActive((current) =>
            event.key === "ArrowDown" ? (current + 1 >= count ? -1 : current + 1) : current <= -1 ? count - 1 : current - 1,
          );
        } else if (event.key === "Enter" && activeOption) {
          event.preventDefault();
          go(activeOption);
        } else if (event.key === "Escape" && open) {
          // Closes the results, keeps the text and the focus; a second Escape is the field's own.
          event.preventDefault();
          close();
        }
      },
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    },
    onSubmit: (event) => {
      const submitted = new FormData(event.currentTarget).get("q");
      const typed = typeof submitted === "string" ? submitted : text;
      if (typed.trim() !== "") source.onSearch?.(typed.trim().replace(/\s+/g, " "));
      close();
    },
    close,
  };

  const clearField = () => {
    const node = input.current;
    if (!node) return;
    node.value = "";
    // The field's own handlers (its clear cross, its active look) follow, as after a key.
    node.dispatchEvent(new Event("input", { bubbles: true }));
    setText("");
    node.focus();
  };

  const results = answer ? (
    <Results
      answer={answer}
      desktop={desktop}
      listId={listId}
      optionId={optionId}
      active={open ? active : -1}
      stale={stale}
      source={source}
      onPick={(option) => {
        if (option.search) source.onSearch?.(option.search);
        close();
      }}
      onSeeAll={() => {
        source.onSearch?.(answer.query);
        close();
      }}
      onClear={clearField}
      setActive={setActive}
    />
  ) : null;

  return (
    <>
      <Popover open={open && desktop}>
        <PopoverAnchor asChild>{children(field)}</PopoverAnchor>
        {desktop ? (
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              // Not a dialog: the list of a combobox whose focus stays in the field.
              role="presentation"
              align={align}
              sideOffset={10}
              collisionPadding={24}
              onOpenAutoFocus={(event) => event.preventDefault()}
              onCloseAutoFocus={(event) => event.preventDefault()}
              onEscapeKeyDown={close}
              onInteractOutside={(event) => {
                // The field and its form are the anchor: typing or clicking there keeps the list.
                const target = event.target as Node | null;
                if (target && anchor.current?.contains(target)) event.preventDefault();
                else close();
              }}
              // A press inside keeps the focus in the field (the keyboard stays, the row's link still opens).
              onMouseDown={(event) => event.preventDefault()}
              data-slot="live-search"
              className="z-50 flex w-[min(760px,calc(100vw-48px))] flex-col rounded-dialog text-ink outline-hidden glass-panel data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2 motion-reduce:animate-none"
            >
              {results}
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        ) : null}
      </Popover>
      {!desktop && open ? (
        <MobileDrawer anchor={anchor} onMouseDown={(event) => event.preventDefault()}>
          {results}
        </MobileDrawer>
      ) : null}
      <span aria-live="polite" role="status" className="sr-only">
        {answer && query !== null && !pending ? source.labels.announce(answer.total, answer.query) : ""}
      </span>
    </>
  );
}

/**
 * The phone's drawer: from just under the field down to the keyboard's top edge, both read
 * from the visual viewport, so it follows the keyboard and a rotation. In a portal: the
 * bar's glass (a backdrop filter) would otherwise hold a fixed element inside it.
 */
function MobileDrawer({
  anchor,
  onMouseDown,
  children,
}: {
  anchor: { current: HTMLElement | null };
  onMouseDown: (event: MouseEvent) => void;
  children: ReactNode;
}) {
  const keyboard = useKeyboardInset();
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const rect = anchor.current?.getBoundingClientRect();
      setTop(rect ? Math.round(rect.bottom + 8) : null);
    };
    measure();
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [anchor, keyboard]);
  if (top === null) return null;
  return createPortal(
    <div
      data-slot="live-search-drawer"
      onMouseDown={onMouseDown}
      style={{ top, bottom: keyboard }}
      className="fixed inset-x-0 z-50 flex flex-col overflow-hidden rounded-t-drawer pt-2.5 text-ink shadow-dialog glass-panel"
    >
      <span aria-hidden="true" className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-line" />
      {children}
    </div>,
    document.body,
  );
}

function Results({
  answer,
  desktop,
  listId,
  optionId,
  active,
  stale,
  source,
  onPick,
  onSeeAll,
  onClear,
  setActive,
}: {
  answer: LiveSearchAnswer;
  desktop: boolean;
  listId: string;
  optionId: (index: number) => string;
  active: number;
  stale: boolean;
  source: LiveSearchSource;
  onPick: (option: Option) => void;
  onSeeAll: () => void;
  onClear: () => void;
  setActive: (index: number) => void;
}) {
  const { labels } = source;
  const A = source.linkAs ?? "a";
  const authors = desktop ? answer.authors : [];
  const headingBooks = `${listId}-books`;
  const headingAuthors = `${listId}-authors`;
  const allHref = source.resultsHref(answer.query);
  const rowClass = (on: boolean) =>
    cn("flex items-center gap-3.5 rounded-field px-3 py-2 text-ink no-underline", on ? "bg-mist" : "hover:bg-paper");

  if (answer.total === 0)
    return (
      <div className="flex flex-col gap-3 px-6 py-6 desktop:px-7">
        <p className="text-[15px] text-ink-2">{labels.empty(answer.query)}</p>
        <button
          type="button"
          onClick={onClear}
          className={cn("self-start rounded-full text-sm font-medium text-accent underline-offset-4 hover:underline", focusRing)}
        >
          {labels.clear}
        </button>
      </div>
    );

  return (
    <>
      <div
        role="listbox"
        id={listId}
        aria-label={labels.list(answer.query)}
        aria-busy={stale || undefined}
        data-stale={stale ? "" : undefined}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2 transition-opacity duration-150 motion-reduce:transition-none desktop:grid desktop:gap-6 desktop:px-4 desktop:pt-4",
          authors.length > 0 && "desktop:grid-cols-[minmax(0,1fr)_248px]",
          stale && "opacity-55",
        )}
      >
        <div role="group" aria-labelledby={headingBooks}>
          <span id={headingBooks} className="block px-3 pt-1 pb-2 text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">
            {labels.books}
          </span>
          {answer.books.map((book, index) => (
            <A
              key={book.id}
              id={optionId(index)}
              role="option"
              aria-selected={active === index}
              tabIndex={-1}
              href={book.href}
              onClick={() => onPick({ id: book.id, href: book.href, kind: "book" })}
              onMouseMove={() => setActive(index)}
              className={rowClass(active === index)}
            >
              <span aria-hidden="true" className="w-[34px] shrink-0">
                <BookCover title={book.title} photo={book.photo ? { src: book.photo, alt: "" } : undefined} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate font-serif text-[17px] leading-tight font-normal">{book.title}</b>
                <span className="block truncate text-[13px] text-muted">{book.byline}</span>
              </span>
              <span className="shrink-0 text-right text-[13px] text-ink-2">
                <span className="block whitespace-nowrap">{book.price}</span>
                <span className="block text-xs text-muted">{book.condition}</span>
              </span>
            </A>
          ))}
        </div>
        {authors.length > 0 ? (
          <div role="group" aria-labelledby={headingAuthors} className="mt-2 desktop:mt-0">
            <span id={headingAuthors} className="block px-3 pt-1 pb-2 text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">
              {labels.authors(authors.length)}
            </span>
            {authors.map((author, index) => {
              const at = answer.books.length + index;
              return (
                <A
                  key={author.id}
                  id={optionId(at)}
                  role="option"
                  aria-selected={active === at}
                  tabIndex={-1}
                  href={author.href}
                  onClick={() => onPick({ id: author.id, href: author.href, kind: "author", search: author.name })}
                  onMouseMove={() => setActive(at)}
                  className={rowClass(active === at)}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-[34px] shrink-0 items-center justify-center rounded-full bg-mist text-xs font-semibold text-ink"
                  >
                    {author.initials}
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate text-sm font-semibold">{author.name}</b>
                    <span className="block truncate text-[12.5px] text-muted">{author.meta}</span>
                  </span>
                </A>
              );
            })}
          </div>
        ) : null}
      </div>
      {desktop ? (
        <A
          href={allHref}
          onClick={onSeeAll}
          data-slot="live-search-all"
          className={cn(
            "mt-1 flex items-center justify-between gap-4 rounded-b-dialog border-t border-line px-7 py-4 text-sm font-medium text-accent no-underline hover:bg-paper",
            focusRing,
          )}
        >
          <span className="truncate">{labels.seeAll(answer.total, answer.query)}</span>
          <kbd className="shrink-0 rounded-md bg-mist px-2 py-0.5 font-mono text-xs text-muted">{labels.enterHint}</kbd>
        </A>
      ) : (
        <div className="shrink-0 px-[18px] pt-2.5 pb-3.5">
          <A
            href={allHref}
            onClick={onSeeAll}
            data-slot="live-search-all"
            className={cn(
              "flex h-12 w-full items-center justify-center rounded-button bg-ink px-5 text-[15px] font-medium text-paper no-underline",
              focusRing,
            )}
          >
            {labels.seeAllShort(answer.total)}
          </A>
        </div>
      )}
    </>
  );
}
