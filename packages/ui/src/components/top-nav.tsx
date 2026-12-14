"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { heroSearchField, useHeroSearchPassed } from "../hooks/use-hero-search.ts";
import { useSlashFocus } from "../hooks/use-slash-focus.ts";
import { focusRing } from "../lib/focus.ts";
import { stopClick } from "../lib/stop-click.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { BarFrame } from "./bar-frame.tsx";
import { Button } from "./button.tsx";
import { InputGroupInput } from "./input-group.tsx";
import { LiveSearch, type LiveSearchField, type LiveSearchSource } from "./live-search.tsx";
import { Logo } from "./logo.tsx";
import { SearchDrawer } from "./search-drawer.tsx";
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
 * Mobile keeps the logo and a search icon only: the cart lives in the tab bar there, under
 * the thumb and with its count (decided for the human, 30/11/2026: it was in both).
 *
 * `search.live` (story 06-05): on a computer the results show in a dropdown under the field
 * while the reader types (`LiveSearch`); on a phone the search icon only opens the search
 * drawer, the field and its results inside (`SearchDrawer`), on every page, `/search`
 * included. Without JavaScript the icon is a link to the search page. `search.drawer` makes
 * the drawer's state the app's, so its other entries (the tab bar's « Chercher », the home's
 * hero) open this same drawer.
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
    /** Names the search drawer's close button (phone). */
    closeLabel?: string;
    /** Under the drawer's field before any answer (phone). */
    hint?: string;
    /** Results while typing; without it the field only submits. */
    live?: LiveSearchSource;
    /**
     * The phone's search drawer, controlled by the app (one per page, opened by every search
     * entry); without it the bar keeps its own state. `idle`: shown in the drawer before typing.
     */
    drawer?: { open: boolean; onOpenChange: (open: boolean) => void; idle?: ReactNode };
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
  const searchHidden = !heroPassed;
  // Phone: the search icon opened the search drawer (the app's state when it gives one).
  const [ownDrawer, setOwnDrawer] = useState(false);
  const drawer = search.drawer?.open ?? ownDrawer;
  const setDrawer = search.drawer?.onOpenChange ?? setOwnDrawer;
  const closeDrawer = useRef(() => setDrawer(false));
  useEffect(() => {
    closeDrawer.current = () => setDrawer(false);
  });
  const field = useRef<HTMLInputElement>(null);
  // Active = focused or holding text: the « / » of the button turns into the magnifier.
  const [focused, setFocused] = useState(false);
  const value = search.value ?? "";
  const [typed, setTyped] = useState(value !== "");
  // A new search, or leaving the results: the field shows what the page now searches.
  useEffect(() => setTyped(value !== ""), [value]);
  // Another page, or another search: the drawer closes.
  useEffect(() => closeDrawer.current(), [value, currentPath]);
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
        "hidden h-[52px] w-full items-center gap-2 rounded-full pr-1.5 pl-[22px] glass-soft desktop:flex",
        "transition-[opacity,translate,scale,box-shadow] duration-250 motion-reduce:transition-none",
        // Focused: a fine accent line and a soft accent halo around the pill.
        "focus-within:ring-1 focus-within:ring-accent/50 focus-within:outline-4 focus-within:outline-offset-1 focus-within:outline-accent-soft",
        searchHidden && "pointer-events-none -translate-y-1.5 scale-98 opacity-0",
      )}
    >
      <InputGroupInput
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
          // Escape leaves the search, the way « / » enters it. preventDefault keeps what
          // was typed: Chrome would otherwise clear a search field on Escape.
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.preventDefault();
          event.currentTarget.blur();
        }}
        // Chrome's own clear button is replaced by ours, below.
        className="h-full min-w-0 appearance-none p-0 text-[15px] text-ink placeholder:font-serif placeholder:text-[19px] placeholder:text-muted placeholder:italic md:text-[15px] [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none"
      />
      <Button
        variant="bare"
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
      </Button>
      <Button
        variant="bare"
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
      </Button>
    </form>
  );

  const counted = cart.count > 0;
  return (
    <BarFrame slot="top-nav">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:grid desktop:h-[70px] desktop:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)] desktop:gap-5 desktop:px-10">
        <div className="flex min-w-0 flex-1 items-center desktop:h-full">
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
        {search.live ? <LiveSearch source={search.live}>{renderForm}</LiveSearch> : renderForm(null)}
        <div className="flex items-center justify-end gap-2.5 desktop:min-w-0">
          <A href={sell.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
            {sell.label}
          </A>
          <A
            href={search.action}
            aria-label={search.submitLabel}
            aria-haspopup={search.live ? "dialog" : undefined}
            onClick={(event) => {
              // With JavaScript the search drawer opens; without, the link opens the search page.
              if (!search.live || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              stopClick(event);
              setDrawer(true);
            }}
            className={iconButtonClass("desktop:hidden")}
          >
            <SearchIcon size={20} />
          </A>
          {/* A computer's only: on a phone the shelf, the cart and the account are in the tab bar. */}
          <div
            data-slot="top-nav-capsule"
            className="hidden h-[52px] items-center gap-0.5 rounded-full px-[5px] glass-soft desktop:flex"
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
      {search.live ? (
        <SearchDrawer
          open={drawer}
          onOpenChange={setDrawer}
          source={search.live}
          action={search.action}
          defaultValue={value}
          idle={search.drawer?.idle}
          labels={{
            title: search.submitLabel,
            label: search.label,
            placeholder: search.placeholder,
            submitLabel: search.submitLabel,
            clearLabel: search.clearLabel,
            closeLabel: search.closeLabel ?? search.clearLabel,
            hint: search.hint,
          }}
        />
      ) : null}
    </BarFrame>
  );
}
