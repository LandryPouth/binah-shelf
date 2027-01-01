"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { useHeroSearchPassed } from "../hooks/use-hero-search.ts";
import { useSlashFocus } from "../hooks/use-slash-focus.ts";
import { drawnLine } from "../lib/drawn-line.ts";
import { focusRing } from "../lib/focus.ts";
import { stopClick } from "../lib/stop-click.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { BarFrame } from "./bar-frame.tsx";
import type { LiveSearchSource } from "./live-search.tsx";
import { Logo } from "./logo.tsx";
import { SearchDrawer } from "./search-drawer.tsx";
import { CartIcon, PersonIcon, SearchIcon, ShelfIcon } from "./nav-icons.tsx";
import { barLinkClass, countPillClass, currentAttr } from "./signet.tsx";

/**
 * The reader's top bar (board `Nav`, mockup v66). Desktop is three columns with the
 * search at the exact centre:
 *
 * - left: logo, main links and « Vendre », the current one underlined;
 * - centre: the search, a quiet field on mist, with what the page shows results for. It only opens the
 *   search panel (`SearchDrawer`), as does « / » from anywhere (unless the person is already typing in a
 *   field); without JavaScript it links to the search page;
 * - right: shelf, cart (accent pill with the count, hidden when empty) and account, named where there
 *   is room.
 *
 * On every page the bar has no surface and no rule while the page sits at its top, so
 * it reads as one block with the page; the glass comes once the page scrolls
 * (`BarFrame`). `overlay` (the home page): the hero has its own search
 * (`data-hero-search`): the bar's search stays hidden (`aria-hidden`, `inert`) until the hero search has
 * gone under the bar. Meanwhile, on a phone, the logo stands in the middle, over the hero's title
 * (owner's requests of 01/01/2027); it slides back to its place as the search comes.
 *
 * Mobile keeps the logo and a search icon only: the cart lives in the tab bar there, under
 * the thumb and with its count (decided for the human, 30/11/2026: it was in both).
 *
 * `search.live` (story 06-05): the results show in the search panel while the reader types
 * (`LiveSearch`), a modal on a computer and a drawer on a phone, on every page, `/search` included.
 * Without JavaScript the field and the phone's icon are links to the search page. `search.drawer` makes
 * the panel's state the app's, so its other entries (the tab bar's « Chercher », the home's hero)
 * open this same panel.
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
    /** « Échap », shown in the panel on a computer. */
    closeKey?: string;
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
  shelf: Target & { text?: string };
  /** `label` is the accessible name with the count, e.g. "Mon panier, 2 livres". */
  /** `text`: its short name, drawn next to the icon while the bar has room. */
  cart: Target & { count: number; text?: string };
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

/** On a phone, the logo gives the middle back as the page's own search comes and goes. */
const SLIDE = "motion-safe:transition-[translate,scale] motion-safe:duration-500 motion-safe:ease-[cubic-bezier(.3,.8,.25,1)]";

/** The bar's words, the size of its button: grey, in ink on their own page. */
const SAID = "text-sm text-muted hover:text-ink aria-[current]:text-ink";

/** A button of the bar with its name next to its icon, where there is room. */
const NAMED = "text-muted hover:text-ink aria-[current]:text-ink xl:w-auto xl:gap-2 xl:px-3.5 xl:text-sm xl:font-medium";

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
  const value = search.value ?? "";
  // Another page, or another search: the drawer closes.
  useEffect(() => closeDrawer.current(), [value, currentPath]);
  // « / » opens the search from anywhere, unless the person is already typing in a field.
  useSlashFocus(useCallback(() => (search.live ? () => setDrawer(true) : null), [search.live, setDrawer]));
  const openSearch = (event: MouseEvent<HTMLElement>) => {
    // With JavaScript the search panel opens; without, or for a new tab, the link opens the search page.
    if (!search.live || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    stopClick(event);
    setDrawer(true);
  };
  const mark = (key: string, href: string) => currentAttr(active === key, href, currentPath);
  // The bar's search: a trigger drawn as a field, with what the page shows results for.
  const trigger = (
    <A
      href={search.action}
      aria-label={value ? `${search.label} : ${value}` : search.label}
      aria-haspopup={search.live ? "dialog" : undefined}
      aria-keyshortcuts="/"
      aria-hidden={searchHidden || undefined}
      inert={searchHidden || undefined}
      data-hidden={searchHidden ? "" : undefined}
      data-slot="top-nav-search"
      onClick={openSearch}
      className={cn(
        "hidden h-11 w-full cursor-text items-center gap-2.5 rounded-full bg-mist/70 pr-2 pl-4 text-muted no-underline hover:bg-mist hover:text-ink desktop:flex",
        "transition-[opacity,translate,scale,background-color] duration-250 motion-reduce:transition-none",
        focusRing,
        searchHidden && "pointer-events-none -translate-y-1.5 scale-98 opacity-0",
      )}
    >
      <SearchIcon size={17} className="shrink-0" />
      <span className={cn("min-w-0 flex-1 truncate text-sm", value && "text-ink")}>{value || search.placeholder}</span>
      <kbd aria-hidden="true" className="hidden size-7 shrink-0 place-items-center rounded-full font-sans text-[13px] leading-none text-muted wide:grid">
        /
      </kbd>
    </A>
  );

  const counted = cart.count > 0;
  return (
    <BarFrame slot="top-nav">
      <div
        data-sign={searchHidden ? "" : undefined}
        className={cn(
          "group/bar mx-auto flex h-15 items-center gap-2.5 px-[18px] desktop:grid desktop:h-[70px] desktop:grid-cols-[minmax(max-content,1fr)_minmax(0,460px)_minmax(max-content,1fr)] desktop:gap-5",
          // The home's hero runs from one edge of the screen to the other: the bar too, on the shelf's margins.
          overlay ? "desktop:px-[2.5vw]" : "max-w-[1320px] desktop:px-10",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center desktop:h-full">
          <A
            href={home.href}
            aria-label={home.label}
            className={cn(
              "flex min-h-11 shrink-0 items-center rounded-full text-ink no-underline",
              SLIDE,
              // A phone has no links here: the logo takes the middle, from its 18 px margin, less half its width.
              "group-data-sign/bar:translate-x-[calc(50vw-18px-50%)] desktop:group-data-sign/bar:translate-x-0",
              focusRing,
            )}
          >
            <Logo size={34} />
          </A>
          <nav aria-label={navLabel} className="ml-2.5 hidden h-full items-stretch desktop:flex">
            {links.map((link) => {
              const on = link.key === active;
              return (
                <A key={link.key} href={link.href} className={cn(barLinkClass(false), SAID)} aria-current={mark(link.key, link.href)}>
                  <span className={cn(drawnLine, on && "bg-[length:100%_1px]")}>{link.label}</span>
                </A>
              );
            })}
            {/* With the two others, so everything one can go to is read in one place. */}
            <A href={sell.href} className={cn(barLinkClass(false), SAID, !searchHidden && "hidden wide:inline-flex")}>
              <span className={drawnLine}>{sell.label}</span>
            </A>
          </nav>
        </div>
        {trigger}
        <div className="flex items-center justify-end gap-2.5 desktop:min-w-0">
          <A
            href={search.action}
            aria-label={search.submitLabel}
            aria-haspopup={search.live ? "dialog" : undefined}
            onClick={openSearch}
            // Like the field on a computer: never two searches on screen, the page's own comes first.
            className={iconButtonClass(cn("desktop:hidden", searchHidden && "invisible"))}
          >
            <SearchIcon size={20} />
          </A>
          {/* A computer's only: on a phone the shelf, the cart and the account are in the tab bar. */}
          <div
            data-slot="top-nav-capsule"
            className="hidden h-[52px] items-center gap-0.5 desktop:flex"
          >
            <A
              href={shelf.href}
              aria-label={shelf.label}
              aria-current={mark("shelf", shelf.href)}
              className={capsuleButton(active === "shelf", cn("hidden desktop:inline-flex", shelf.text && NAMED))}
            >
              <ShelfIcon size={21} />
              {shelf.text ? <span className="hidden xl:inline">{shelf.text}</span> : null}
            </A>
            <A href={cart.href} aria-label={cart.label} aria-current={mark("cart", cart.href)} className={capsuleButton(active === "cart", cart.text ? NAMED : undefined)}>
              <CartIcon size={21} />
              {cart.text ? <span className="hidden xl:inline">{cart.text}</span> : null}
              {counted ? (
                <span
                  aria-hidden="true"
                  data-count=""
                  className={cn(countPillClass, "absolute top-1 right-0.5 ring-2 ring-surface", cart.text && "xl:right-auto xl:left-6")}
                >
                  {cart.count}
                </span>
              ) : null}
            </A>
            {account ? (
              <>
                <A
                  href={account.href}
                  aria-label={account.label}
                  aria-current={mark("account", account.href)}
                  className={capsuleButton(
                    active === "account",
                    cn("hidden desktop:inline-flex", !account.initials && "wide:ml-2 wide:w-auto wide:bg-ink wide:px-5 wide:text-sm wide:font-semibold wide:text-paper wide:hover:bg-ink-2"),
                  )}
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
                    <>
                      <PersonIcon size={21} className="wide:hidden" />
                      <span className="hidden wide:inline">{account.label}</span>
                    </>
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
            closeKey: search.closeKey,
            hint: search.hint,
          }}
        />
      ) : null}
    </BarFrame>
  );
}
