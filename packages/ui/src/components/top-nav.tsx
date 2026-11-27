"use client";

import type { ReactNode } from "react";
import { useScrolled } from "../hooks/use-scrolled.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";
import { CartIcon, PersonIcon, SearchIcon, ShelfIcon } from "./nav-icons.tsx";
import { Signet, barLinkClass, currentAttr, signetLabelClass } from "./signet.tsx";

/**
 * The reader's top bar (board `Nav`, "signet" version, mockup v62). Desktop is three
 * columns with the search at the exact centre of the bar: logo and main links (the
 * current one carries the signet) on the left; the borderless search pill, ended by a
 * round accent submit button, in the middle; "Vendre", shelf, bag and account on the
 * right. Mobile keeps the logo, a search icon and the bag.
 *
 * `overlay` (the home page): the bar has no surface and no rule while the
 * page sits at its top, so it reads as one block with the hero under it; the glass and
 * the rule come back once the page scrolls.
 *
 * Presentational: the app passes hrefs, translated labels and the active item. The
 * delivery-area chip of the board waits for real data (no fake area).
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
   * `submitLabel` names the round button (desktop) and the search icon (mobile).
   */
  search: { action: string; label: string; placeholder: string; submitLabel: string };
  sell: Target;
  shelf: Target;
  /** `label` is the accessible name and receives the count, e.g. "Mon panier, 2 livres". */
  bag: Target & { count: number };
  account?: Target;
  /** Over the home hero: transparent until the page scrolls. */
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

export function TopNav({
  home,
  links,
  active,
  currentPath,
  navLabel,
  search,
  sell,
  shelf,
  bag,
  account,
  overlay = false,
  end,
  linkAs: A = "a",
}: TopNavProps) {
  const scrolled = useScrolled();
  const over = overlay && !scrolled;
  const mark = (key: string, href: string) => currentAttr(active === key, href, currentPath);
  return (
    <header
      data-slot="top-nav"
      data-over={over ? "" : undefined}
      className={cn(
        "sticky top-0 z-50 border-b transition-[background-color,border-color,backdrop-filter] duration-300 motion-reduce:transition-none",
        over ? "border-transparent bg-transparent" : "border-line bg-paper/75 backdrop-blur-lg",
      )}
    >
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
        <form
          role="search"
          action={search.action}
          className={cn(
            "hidden h-[46px] w-full items-center gap-2.5 rounded-full pr-1 pl-5 transition-colors desktop:flex",
            "focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent",
            over ? "bg-surface/62 hover:bg-surface/82" : "bg-ink/5 hover:bg-ink/8",
          )}
        >
          <input
            type="search"
            name="q"
            aria-label={search.label}
            placeholder={search.placeholder}
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:font-serif placeholder:text-[17px] placeholder:text-muted placeholder:italic"
          />
          <button
            type="submit"
            aria-label={search.submitLabel}
            className={cn(
              "inline-flex size-[38px] shrink-0 items-center justify-center rounded-full bg-accent text-surface hover:bg-accent-strong",
              focusRing,
            )}
          >
            <SearchIcon size={18} />
          </button>
        </form>
        <div className="flex items-center justify-end gap-2.5 desktop:min-w-0">
          <A href={sell.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
            {sell.label}
          </A>
          <A href={search.action} aria-label={search.submitLabel} className={iconButtonClass("desktop:hidden")}>
            <SearchIcon size={20} />
          </A>
          <A
            href={shelf.href}
            aria-label={shelf.label}
            aria-current={mark("shelf", shelf.href)}
            className={iconButtonClass("hidden desktop:inline-flex", active === "shelf")}
          >
            <ShelfIcon size={21} />
          </A>
          <A
            href={bag.href}
            aria-label={bag.label}
            aria-current={mark("cart", bag.href)}
            className={cn(
              "inline-flex h-11 items-center gap-2 rounded-full pr-[15px] pl-[13px] text-ink no-underline ring-1 ring-inset hover:ring-ink",
              active === "cart" ? "bg-ink/6 ring-ink" : "ring-line",
              focusRing,
            )}
          >
            <CartIcon size={20} />
            <span className="font-serif text-[22px] leading-none tabular-nums">{bag.count}</span>
          </A>
          {account ? (
            <A
              href={account.href}
              aria-label={account.label}
              aria-current={mark("account", account.href)}
              className={iconButtonClass("hidden desktop:inline-flex", active === "account")}
            >
              <PersonIcon size={21} />
            </A>
          ) : null}
          {end}
        </div>
      </div>
    </header>
  );
}
