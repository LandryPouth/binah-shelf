"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { drawnLine } from "../lib/drawn-line.ts";
import { focusRing } from "../lib/focus.ts";
import type { LinkComponent } from "../lib/link.ts";
import { cn } from "../lib/utils.ts";
import { BookCover } from "./book-cover.tsx";
import { Button } from "./button.tsx";
import { ScrollArea } from "./scroll-area.tsx";

/**
 * The live search of story 06-05: results while the reader types, right under the field, in the site's one
 * search panel (`SearchDrawer`: a modal on a computer, a drawer on a phone; owner's request of 01/01/2027).
 *
 * - Computer: the books in a list and the authors under them; beside them the book pointed at shows its
 *   whole cover over its title and price, as on the panel's shelves.
 * - Phone: the books only, « Voir les N résultats » under them.
 *
 * The field is an ARIA combobox: ↑/↓ move through the rows (`aria-activedescendant`, the
 * focus stays in the field), Enter opens the active row or, with none, submits the form
 * (the full results), Escape closes the panel. The number of results is announced once per
 * answer (`aria-live="polite"`).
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
  /** « Mongo Beti · 3 boutiques ». */
  byline: string;
  /** The other title the words matched (story 15-03), « *Houseboy* (anglais) », under the book's own. */
  matched?: ReactNode;
  /** The book's languages when it is in several (story 15-11), « Français, anglais », under the byline. */
  languages?: ReactNode;
  /** « 2 000 F », the book's lowest price. */
  price: string;
  /** « dès », before the price when several shops have the book (story 04-10). */
  from?: string;
  /** The seller's photo of the copy; without one, the generated cover. */
  photo?: string | null;
};

export type LiveSearchAuthor = {
  id: string;
  href: string;
  name: string;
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
  /** On the book shown beside the list: « Voir le livre → ». */
  open: string;
  /** When nothing is found, with `askHref`: « Demander ce livre aux libraires ». */
  ask?: string;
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
  /** Where a reader asks the bookshops for a book the search does not find. */
  askHref?: string;
  /** The reader asked for the full results of `query` (Enter, the magnifier, « Voir les N résultats »). */
  onSearch?: (query: string) => void;
  labels: LiveSearchLabels;
  linkAs?: LinkComponent;
  /** Milliseconds after the last key before asking; 200 by default. */
  delay?: number;
  /** The longest query the search accepts: the field takes no more (`maxLength`), so Enter never loses what was typed. */
  maxLength?: number;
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
    maxLength: number | undefined;
    onInput: (event: FormEvent<HTMLInputElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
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
  /** What the field holds when it mounts (a drawer opened on `/search?q=…`): its results are asked at once. */
  defaultText?: string;
  /**
   * The reader leaves the search: a row, « Voir les N résultats », an author or a submit.
   * The phone's drawer closes on it, whatever the next address (review 06-05: the same path
   * with another query left it open).
   */
  onLeave?: () => void;
  /** Shown under the field while no result is (before the first answer, after a failure), and under « Aucun livre ». */
  idle?: ReactNode;
  /** Renders the field's form. */
  children: (field: LiveSearchField) => ReactElement;
};

export function LiveSearch({ source, defaultText = "", onLeave, idle, children }: LiveSearchProps) {
  const wide = useIsDesktop();
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const input = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState(defaultText);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const query = source.read(text);
  const { answer, pending } = useLiveAnswer(query, source.fetch, source.delay);
  const open = !dismissed && query !== null && answer !== null;
  const stale = pending || (answer !== null && answer.query !== query);

  const options: Option[] = answer
    ? [
        ...answer.books.map((book) => ({ id: book.id, href: book.href, kind: "book" as const })),
        ...(wide ? answer.authors.map((author) => ({ id: author.id, href: author.href, kind: "author" as const, search: author.name })) : []),
      ]
    : [];
  const activeOption = open && active >= 0 ? options[active] : undefined;
  // The listbox exists only when something was found; « Aucun livre » is a message, not a list.
  const listed = open && answer !== null && answer.total > 0;

  // A new answer starts again from the field.
  useEffect(() => setActive(-1), [answer]);

  const close = useCallback(() => {
    setDismissed(true);
    setActive(-1);
  }, []);

  const leave = () => {
    close();
    onLeave?.();
  };

  const go = (option: Option) => {
    if (option.search) source.onSearch?.(option.search);
    leave();
    source.navigate(option.href);
  };

  const field: LiveSearchField = {
    input: {
      ref: (node) => {
        input.current = node;
      },
      role: "combobox",
      "aria-expanded": open,
      "aria-controls": listed ? listId : undefined,
      "aria-autocomplete": "list",
      "aria-activedescendant": activeOption ? optionId(active) : undefined,
      autoComplete: "off",
      maxLength: source.maxLength,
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
        }
      },
    },
    onSubmit: (event) => {
      const submitted = new FormData(event.currentTarget).get("q");
      const typed = typeof submitted === "string" ? submitted : text;
      if (typed.trim() !== "") source.onSearch?.(typed.trim().replace(/\s+/g, " "));
      leave();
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
      wide={wide}
      listId={listId}
      optionId={optionId}
      active={open ? active : -1}
      stale={stale}
      source={source}
      onPick={(option) => {
        if (option.search) source.onSearch?.(option.search);
        leave();
      }}
      onSeeAll={() => {
        source.onSearch?.(answer.query);
        leave();
      }}
      onClear={clearField}
      onLeave={leave}
      setActive={setActive}
    />
  ) : null;

  const status = (
    <span aria-live="polite" role="status" data-slot="live-search-status" className="sr-only">
      {answer && query !== null && !pending ? source.labels.announce(answer.total, answer.query) : ""}
    </span>
  );

  return (
    <>
      {children(field)}
      {open && answer.total > 0 ? results : null}
      {open && answer.total === 0 ? (
        <ScrollArea data-slot="live-search-results" className="flex min-h-0 flex-1 flex-col" viewportClassName="h-auto min-h-0 flex-1 [&>div]:flex! [&>div]:min-h-full! [&>div]:flex-col">
          {results}
          {idle}
        </ScrollArea>
      ) : null}
      {open ? null : idle ? (
        <ScrollArea data-slot="live-search-idle" className="flex min-h-0 flex-1 flex-col" viewportClassName="h-auto min-h-0 flex-1 [&>div]:flex! [&>div]:min-h-full! [&>div]:flex-col">
          {idle}
        </ScrollArea>
      ) : null}
      {status}
    </>
  );
}

/** The words typed, where they are in a title: whatever the accents and the case. */
function Found({ text, query }: { text: string; query: string }) {
  const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const letters = Array.from(text);
  const folded = letters.map(plain);
  const wanted = plain(query);
  // A letter that folds into several (« œ ») would shift the places: then nothing is marked.
  const at = folded.every((letter) => letter.length === 1) ? folded.join("").indexOf(wanted) : -1;
  if (at < 0) return text;
  return (
    <>
      {letters.slice(0, at).join("")}
      <mark className="bg-accent-soft text-ink">{letters.slice(at, at + wanted.length).join("")}</mark>
      {letters.slice(at + wanted.length).join("")}
    </>
  );
}

function Results({
  answer,
  wide,
  listId,
  optionId,
  active,
  stale,
  source,
  onPick,
  onSeeAll,
  onClear,
  onLeave,
  setActive,
}: {
  answer: LiveSearchAnswer;
  /** The modal of a computer; otherwise the drawer of a phone. */
  wide: boolean;
  listId: string;
  optionId: (index: number) => string;
  active: number;
  stale: boolean;
  source: LiveSearchSource;
  onPick: (option: Option) => void;
  onSeeAll: () => void;
  onClear: () => void;
  /** The reader goes elsewhere (« Demander ce livre »). */
  onLeave: () => void;
  setActive: (index: number) => void;
}) {
  const { labels } = source;
  const A = source.linkAs ?? "a";
  const authors = wide ? answer.authors : [];
  const headingBooks = `${listId}-books`;
  const headingAuthors = `${listId}-authors`;
  const allHref = source.resultsHref(answer.query);
  // The book beside the list: the one pointed at, the first before that.
  const shown = answer.books[active] ?? answer.books[0];
  const rowClass = (on: boolean) =>
    cn("flex items-center gap-4 rounded-field px-3 py-2 text-ink no-underline transition-colors duration-150", on && "bg-paper");

  if (answer.total === 0)
    return (
      <div className="px-[18px] pt-6 desktop:px-8 desktop:pt-8">
        <p className="font-serif text-[20px] leading-tight text-ink desktop:text-[24px]">{labels.empty(answer.query)}</p>
        <div className="mt-3 flex flex-wrap gap-x-6">
          {source.askHref && labels.ask ? (
            <A href={source.askHref} onClick={onLeave} className={cn("group/link inline-flex min-h-11 items-center rounded-full text-[15px] font-medium text-accent-strong no-underline", focusRing)}>
              <span className={drawnLine}>{labels.ask}</span>
            </A>
          ) : null}
          <Button variant="bare" type="button" onClick={onClear} className={cn("group/link min-h-11 rounded-full text-[15px] text-muted hover:text-ink", focusRing)}>
            <span className={drawnLine}>{labels.clear}</span>
          </Button>
        </div>
      </div>
    );

  const heading = "block px-3 pt-1 pb-2 text-[13px] font-medium text-ink";
  const list = (
    <div
      role="listbox"
      id={listId}
      aria-label={labels.list(answer.query)}
      aria-busy={stale || undefined}
      data-stale={stale ? "" : undefined}
      className={cn("px-2 pt-4 pb-3 transition-opacity duration-150 motion-reduce:transition-none desktop:px-5 desktop:pt-6", stale && "opacity-55")}
    >
      <div role="group" aria-labelledby={headingBooks}>
        <span id={headingBooks} className={heading}>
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
            <span aria-hidden="true" className="w-[38px] shrink-0">
              <BookCover title={book.title} photo={book.photo ? { src: book.photo, alt: "" } : undefined} />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate font-serif text-[17px] leading-tight font-normal">
                <Found text={book.title} query={answer.query} />
              </b>
              {book.matched ? <span className="block truncate text-sm desktop:text-[13px] text-ink-2">{book.matched}</span> : null}
              <span className="block truncate text-sm desktop:text-[13px] text-muted">{book.byline}</span>
              {book.languages ? <span className="block truncate text-sm desktop:text-[13px] text-muted">{book.languages}</span> : null}
            </span>
            <span className="shrink-0 text-right text-[14px] whitespace-nowrap text-ink">
              {book.from ? <span className="text-[13px] text-muted desktop:text-xs">{book.from} </span> : null}
              {book.price}
            </span>
          </A>
        ))}
      </div>
      {authors.length > 0 ? (
        <div role="group" aria-labelledby={headingAuthors} className="mt-4">
          <span id={headingAuthors} className={heading}>
            {labels.authors(authors.length)}
          </span>
          <div className="grid grid-cols-2">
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
                  <span className="min-w-0">
                    <b className="block truncate font-serif text-[16px] leading-tight font-normal">
                      <Found text={author.name} query={answer.query} />
                    </b>
                    <span className="block truncate text-sm desktop:text-[13px] text-muted">{author.meta}</span>
                  </span>
                </A>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <div data-slot="live-search-results" className="flex min-h-0 flex-1 flex-col">
      <div className={cn("grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]", wide ? "grid-cols-[minmax(0,1fr)_minmax(220px,34%)]" : "grid-cols-[minmax(0,1fr)]")}>
        <ScrollArea className="flex min-h-0 flex-col" viewportClassName="h-auto min-h-0 flex-1 [&>div]:block!">
          {list}
        </ScrollArea>
        {wide && shown ? (
          // The same link as its row, for the mouse only.
          <A
            href={shown.href}
            tabIndex={-1}
            aria-hidden="true"
            data-slot="live-search-shown"
            onClick={() => onPick({ id: shown.id, href: shown.href, kind: "book" })}
            className={cn("group/link flex min-h-0 flex-col overflow-hidden pt-7 pr-8 pb-5 pl-6 text-ink no-underline transition-opacity duration-150", stale && "opacity-55")}
          >
            <span className="flex h-[272px] min-h-0 shrink items-end">
              {shown.photo ? (
                // Whole, at its own proportions: never cropped.
                <img
                  key={shown.id}
                  src={shown.photo}
                  alt=""
                  className="block max-h-full max-w-full rounded-l-cover-spine rounded-r-cover shadow-cover motion-safe:animate-bs-shelve"
                />
              ) : (
                <BookCover key={shown.id} title={shown.title} author={shown.author} className="w-[181px] motion-safe:animate-bs-shelve" />
              )}
            </span>
            <span className="mt-5 line-clamp-2 shrink-0 font-serif text-[22px] leading-[1.15] tracking-[-0.01em]">{shown.title}</span>
            <span className="mt-1 shrink-0 truncate text-[14px] text-muted">{shown.byline}</span>
            <span className="mt-2.5 flex shrink-0 items-baseline justify-between gap-3 text-[17px] text-ink">
              <span>
                {shown.from ? <span className="text-[13px] text-muted">{shown.from} </span> : null}
                {shown.price}
              </span>
              <span className={cn(drawnLine, "text-[14px] font-medium text-accent-strong")}>{labels.open}</span>
            </span>
          </A>
        ) : null}
      </div>
      <A
        href={allHref}
        onClick={onSeeAll}
        data-slot="live-search-all"
        className={cn(
          "group/link flex min-h-14 shrink-0 items-center justify-between gap-4 border-t border-line bg-surface px-5 text-[15px] font-medium text-accent-strong no-underline pb-[env(safe-area-inset-bottom)] desktop:px-8",
          focusRing,
        )}
      >
        <span className={cn(drawnLine, "truncate")}>{wide ? labels.seeAll(answer.total, answer.query) : labels.seeAllShort(answer.total)}</span>
        {wide ? <kbd className="shrink-0 font-sans text-[13px] font-normal text-muted">{labels.enterHint}</kbd> : <span aria-hidden="true">→</span>}
      </A>
    </div>
  );
}
