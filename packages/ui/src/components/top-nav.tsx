"use client";

import { ChevronLeftIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { heroSearchField, useHeroSearchPassed } from "../hooks/use-hero-search.ts";
import { useSlashFocus } from "../hooks/use-slash-focus.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { BarFrame } from "./bar-frame.tsx";
import { LiveSearch, type LiveSearchField, type LiveSearchSource } from "./live-search.tsx";
import { Logo } from "./logo.tsx";
import { CartIcon, PersonIcon, SearchIcon, ShelfIcon } from "./nav-icons.tsx";
import { Signet, barLinkClass, countPillClass, currentAttr, signetLabelClass } from "./signet.tsx";

/**
 * The reader's top bar (board `Nav`, mockup v66). Desktop is three columns with the
 * search at the exact centre:
 *
 * - left: logo and main links, the current one carrying the signet;
 * - centre: the search, a glass "island" (`glass-soft`: blur, saturation, a light edge, a light shadow), a serif
 *   italic placeholder and one round 42 px submit button (mockup v67): at rest it shows
 *   « / » on mist, the keyboard shortcut; once the search is active (focused, or
 *   holding text) the « / » turns away and the magnifier turns in on an accent disc.
 *   « / » puts the focus in it (unless the person is already typing in a field), and
 *   Escape takes it out, keeping the text;
 * - right: « Vendre », then a white capsule of the same shadow: shelf, cart (accent pill
 *   with the count, hidden when empty), a hairline, account.
 *
 * On every page the bar has no surface and no rule while the page sits at its top, so
 * it reads as one block with the page; the glass comes once the page scrolls
 * (`BarFrame`). `overlay` (the home page): the hero has its own search
 * (`data-hero-search`): the bar's
 * search stays hidden (`aria-hidden`, `inert`) until the hero search has gone under the
 * bar, and « / » goes to the hero's meanwhile.
 *
 * Mobile keeps the logo, a search icon and the cart, without the capsule's surface. The
 * search icon unfolds the field inside the bar (a back chevron folds it again); without
 * JavaScript it is a link to the search page.
 *
 * `search.live` (story 06-05): the results show while the reader types, a dropdown under
 * the field on a computer and a drawer above the keyboard on a phone (`LiveSearch`).
 * Presentational: the app passes hrefs, translated labels and the active item.
 */
export type TopNavLink = { key: string; href: string; label: string };
type Target = { href: string; label: string };

export type TopNavProps = {
  home: Target;
  links: TopNavLink[];
  /** A key of `links`, or `shelf`, `cart`, `account` when the page is one of those. */
  active?: string;
  /** The URL's path: `aria-current` says "page" only on the item's own page. */
  currentPath?: string;
  /** Accessible name of the main `<nav>`. */
  navLabel: string;
  /**
   * The search submits `q` to `action`. `label` names the field, `placeholder` invites,
   * `submitLabel` names the round button (desktop) and the search icon (mobile);
   * `clearLabel` the small cross that empties the field once something is typed.
   */
  search: {
    action: string;
    label: string;
    placeholder: string;
    submitLabel: string;
    clearLabel: string;
    /** What the page is showing results for (`/search?q=`): the field keeps it, editable. Empty elsewhere. */
    value?: string;
    /** Names the chevron that folds the unfolded field on a phone. */
    closeLabel?: string;
    /** Results while typing; without it the field only submits. */
    live?: LiveSearchSource;
  };
  sell: Target;
  shelf: Target;
  /** `label` is the accessible name with the count, e.g. "Mon panier, 2 livres". */
  cart: Target & { count: number };
  /** The account: with `initials` (signed in), a round avatar in place of the person icon. */
  account?: Target & { initials?: string };
  /** The home page: the bar's search waits until the hero's has gone under the bar. */
  overlay?: boolean;
  end?: ReactNode;
  linkAs?: LinkComponent;
};

/** Text link of the bar's right side ("Vendre", "Voir ma boutique"). */
export const navLinkClass = (on: boolean) =>
  cn(
    "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-2 no-underline",
    "hover:bg-ink/6 hover:text-ink",
    focusRing,
    on && "bg-ink/6 text-ink",
  );

export const iconButtonClass = (extra?: string, on = false) =>
  cn(
    "inline-flex size-11 items-center justify-center rounded-full text-ink no-underline hover:bg-ink/6",
    focusRing,
    on && "bg-ink/6",
    extra,
  );

/** A button of the capsule: 44 px, mist on hover and on its own page. */
const capsuleButton = (on: boolean, extra?: string) =>
  cn(
    "relative inline-flex size-11 items-center justify-center rounded-full text-ink no-underline hover:bg-mist",
    focusRing,
    on && "bg-mist",
    extra,
  );

export function TopNav({
  home,
  links,
  active,
  currentPath,
  navLabel,
  search,
  sell,
  shelf,
  cart,
  account,
  overlay = false,
  end,
  linkAs: A = "a",
}: TopNavProps) {
  const heroPassed = useHeroSearchPassed(overlay);
  // Phone: the search icon unfolded the field inside the bar.
  const [unfolded, setUnfolded] = useState(false);
  const searchHidden = !heroPassed && !unfolded;
  const field = useRef<HTMLInputElement>(null);
  // Active = focused or holding text: the « / » of the button turns into the magnifier.
  const [focused, setFocused] = useState(false);
  const value = search.value ?? "";
  const [typed, setTyped] = useState(value !== "");
  // A new search, or leaving the results: the field shows what the page now searches.
  useEffect(() => setTyped(value !== ""), [value]);
  // Another page, or another search: the bar folds back.
  useEffect(() => setUnfolded(false), [value, currentPath]);
  const searchActive = focused || typed;
  useSlashFocus(useCallback(() => (searchHidden ? heroSearchField() : field.current), [searchHidden]));
  const mark = (key: string, href: string) => currentAttr(active === key, href, currentPath);
  const renderForm = (live: LiveSearchField | null) => (
    <form
      role="search"
      onSubmit={live?.onSubmit}
      action={search.action}
      aria-hidden={searchHidden || undefined}
      inert={searchHidden || undefined}
      data-hidden={searchHidden ? "" : undefined}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className={cn(
        unfolded ? "flex" : "hidden",
        "h-12 w-full items-center gap-2 rounded-full pr-1.5 pl-[22px] glass-soft desktop:flex desktop:h-[52px]",
        "transition-[opacity,translate,scale,box-shadow] duration-250 motion-reduce:transition-none",
        // Focused: a fine accent line and a soft accent halo around the pill.
        "focus-within:ring-1 focus-within:ring-accent/50 focus-within:outline-4 focus-within:outline-offset-1 focus-within:outline-accent-soft",
        searchHidden && "pointer-events-none -translate-y-1.5 scale-98 opacity-0",
      )}
    >
      <input
        {...live?.input}
        ref={(node) => {
          field.current = node;
          live?.input.ref(node);
        }}
        // Remounted when the page's query changes, so the field shows it again (or empties).
        key={value}
        defaultValue={value}
        type="search"
        name="q"
        aria-label={search.label}
        placeholder={search.placeholder}
        onInput={(event) => {
          live?.input.onInput(event);
          setTyped(event.currentTarget.value !== "");
        }}
        onKeyDown={(event) => {
          // The live results first: Escape there closes them and keeps the focus.
          live?.input.onKeyDown(event);
          // Escape leaves the search, the way « / » enters it (and folds it on a phone).
          // preventDefault keeps what was typed: Chrome would otherwise clear a search
          // field on Escape.
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          event.currentTarget.blur();
          setUnfolded(false);
        }}
        // Chrome's own clear button is replaced by ours, below.
        className="h-full min-w-0 flex-1 appearance-none border-0 bg-transparent text-[15px] text-ink outline-none placeholder:font-serif placeholder:text-[19px] placeholder:text-muted placeholder:italic [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
      />
      <button
        type="button"
        aria-label={search.clearLabel}
        hidden={!typed}
        onClick={() => {
          const input = field.current;
          if (!input) return;
          input.value = "";
          // As after a key: the cross hides, the live results let go of the old text.
          input.dispatchEvent(new Event("input", { bubbles: true }));
          setTyped(false);
          input.focus();
        }}
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors duration-150 hover:bg-mist hover:text-ink motion-reduce:transition-none",
          focusRing,
        )}
      >
        <XIcon size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <button
        type="submit"
        aria-label={search.submitLabel}
        aria-keyshortcuts="/"
        data-active={searchActive ? "" : undefined}
        className={cn(
          "relative grid size-[42px] shrink-0 place-items-center overflow-hidden rounded-full",
          "transition-colors duration-220 motion-reduce:transition-none",
          searchActive ? "bg-accent text-surface hover:bg-accent-strong" : "bg-mist text-muted",
          focusRing,
        )}
      >
        <span
          aria-hidden="true"
          data-slot="search-slash"
          className={cn(
            "col-start-1 row-start-1 font-mono text-base leading-none font-medium transition-[opacity,rotate,scale] duration-300 ease-[cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none",
            searchActive && "scale-60 rotate-90 opacity-0",
          )}
        >
          /
        </span>
        <span
          aria-hidden="true"
          data-slot="search-glass"
          className={cn(
            "col-start-1 row-start-1 transition-[opacity,rotate,scale] duration-300 ease-[cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none",
            searchActive ? "opacity-100" : "scale-60 -rotate-90 opacity-0",
          )}
        >
          <SearchIcon size={18} />
        </span>
      </button>
    </form>
  );

  const counted = cart.count > 0;
  return (
    <BarFrame slot="top-nav">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:grid desktop:h-[70px] desktop:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)] desktop:gap-5 desktop:px-10">
        <div className={cn("min-w-0 flex-1 items-center desktop:flex desktop:h-full", unfolded ? "hidden" : "flex")}>
          <A
            href={home.href}
            aria-label={home.label}
            className={cn("flex min-h-11 items-center rounded-full text-ink no-underline", focusRing)}
          >
            <Logo size={34} />
          </A>
          <nav aria-label={navLabel} className="ml-2.5 hidden h-full items-stretch desktop:flex">
            {links.map((link) => {
              const on = link.key === active;
              return (
                <A key={link.key} href={link.href} className={barLinkClass(on)} aria-current={mark(link.key, link.href)}>
                  {on ? <Signet /> : null}
                  <span className={signetLabelClass(on)}>{link.label}</span>
                </A>
              );
            })}
          </nav>
        </div>
        {unfolded ? (
          <button
            type="button"
            aria-label={search.closeLabel ?? search.clearLabel}
            onClick={() => setUnfolded(false)}
            className={iconButtonClass("-ml-2 shrink-0 desktop:hidden")}
          >
            <ChevronLeftIcon size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        ) : null}
        {search.live ? <LiveSearch source={search.live}>{renderForm}</LiveSearch> : renderForm(null)}
        <div className={cn("items-center justify-end gap-2.5 desktop:flex desktop:min-w-0", unfolded ? "hidden" : "flex")}>
          <A href={sell.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
            {sell.label}
          </A>
          <A
            href={search.action}
            aria-label={search.submitLabel}
            onClick={(event) => {
              // With JavaScript the field unfolds in the bar; without, the link opens the search page.
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              flushSync(() => setUnfolded(true));
              // In the tap itself, so a phone opens its keyboard.
              field.current?.focus();
            }}
            className={iconButtonClass("desktop:hidden")}
          >
            <SearchIcon size={20} />
          </A>
          <div
            data-slot="top-nav-capsule"
            className="flex h-[46px] items-center gap-0.5 rounded-full desktop:h-[52px] desktop:px-[5px] desktop:glass-soft"
          >
            <A
              href={shelf.href}
              aria-label={shelf.label}
              aria-current={mark("shelf", shelf.href)}
              className={capsuleButton(active === "shelf", "hidden desktop:inline-flex")}
            >
              <ShelfIcon size={21} />
            </A>
            <A href={cart.href} aria-label={cart.label} aria-current={mark("cart", cart.href)} className={capsuleButton(active === "cart")}>
              <CartIcon size={21} />
              {counted ? (
                <span
                  aria-hidden="true"
                  data-count=""
                  className={cn(countPillClass, "absolute top-1 right-0.5 ring-2 ring-surface")}
                >
                  {cart.count}
                </span>
              ) : null}
            </A>
            {account ? (
              <>
                <span aria-hidden="true" className="mx-[3px] hidden h-[22px] w-px bg-line desktop:block" />
                <A
                  href={account.href}
                  aria-label={account.label}
                  aria-current={mark("account", account.href)}
                  className={capsuleButton(active === "account", "hidden desktop:inline-flex")}
                >
                  {account.initials ? (
                    <span
                      aria-hidden="true"
                      data-slot="avatar"
                      className="inline-flex size-9 items-center justify-center rounded-full bg-sky text-[12px] font-semibold text-ink"
                    >
                      {account.initials}
                    </span>
                  ) : (
                    <PersonIcon size={21} />
                  )}
                </A>
              </>
            ) : null}
          </div>
          {end}
        </div>
      </div>
    </BarFrame>
  );
}
