import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";
import { CartIcon, PersonIcon, SearchIcon, ShelfIcon } from "./nav-icons.tsx";
import { Signet, barLinkClass, signetLabelClass } from "./signet.tsx";

/**
 * The reader's top bar (board `Nav`, "signet" version of 27/11): logo, main links
 * with the signet on the current one (desktop), the rounded search field (desktop)
 * or a search icon (mobile), "Vendre", shelf, the bag with its count, and account.
 * Presentational: the app passes hrefs, translated labels and the active link.
 * The delivery-area chip of the board waits for real data (no fake area).
 */
export type TopNavLink = { key: string; href: string; label: string };
type Target = { href: string; label: string };

export type TopNavProps = {
  home: Target;
  links: TopNavLink[];
  active?: string;
  /** Accessible name of the main `<nav>`. */
  navLabel: string;
  /** The search field submits `q` to `action`; `label` names it, `placeholder` invites. */
  search: { action: string; label: string; placeholder: string; iconLabel: string };
  sell: Target;
  shelf: Target;
  /** `label` is the accessible name and receives the count, e.g. "Mon sac, 2 livres". */
  bag: Target & { count: number };
  account?: Target;
  end?: ReactNode;
  linkAs?: LinkComponent;
};

/** Text link of the bar's right side ("Vendre", "Voir ma boutique"). */
export const navLinkClass = (on: boolean) =>
  cn(
    "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-2 no-underline",
    "hover:bg-ink/6 hover:text-ink",
    on && "text-ink",
  );

export const iconButtonClass = (extra?: string) =>
  cn("inline-flex size-11 items-center justify-center rounded-full text-ink no-underline hover:bg-ink/6", extra);

export function TopNav({ home, links, active, navLabel, search, sell, shelf, bag, account, end, linkAs: A = "a" }: TopNavProps) {
  return (
    <header data-slot="top-nav" className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:h-[70px] desktop:gap-4 desktop:px-10">
        <A href={home.href} aria-label={home.label} className="flex min-h-11 items-center text-ink no-underline">
          <Logo size={34} />
        </A>
        <nav aria-label={navLabel} className="ml-2.5 hidden h-full items-stretch desktop:flex">
          {links.map((link) => {
            const on = link.key === active;
            return (
              <A key={link.key} href={link.href} className={barLinkClass(on)} aria-current={on ? "page" : undefined}>
                {on ? <Signet /> : null}
                <span className={signetLabelClass(on)}>{link.label}</span>
              </A>
            );
          })}
        </nav>
        <form
          role="search"
          action={search.action}
          className={cn(
            "hidden h-[46px] max-w-[560px] flex-1 items-center gap-2.5 rounded-full bg-surface pr-[5px] pl-4 text-muted desktop:flex",
            "ring-1 ring-line ring-inset focus-within:ring-2 focus-within:ring-accent",
          )}
        >
          <SearchIcon size={20} />
          <input
            type="search"
            name="q"
            aria-label={search.label}
            placeholder={search.placeholder}
            className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:font-serif placeholder:text-[17px] placeholder:text-muted placeholder:italic"
          />
        </form>
        <div className="flex-1 desktop:hidden" />
        <A href={sell.href} className={cn(navLinkClass(false), "ml-auto hidden desktop:inline-flex")}>
          {sell.label}
        </A>
        <A href={search.action} aria-label={search.iconLabel} className={iconButtonClass("desktop:hidden")}>
          <SearchIcon size={20} />
        </A>
        <A href={shelf.href} aria-label={shelf.label} className={iconButtonClass("hidden desktop:inline-flex")}>
          <ShelfIcon size={21} />
        </A>
        <A
          href={bag.href}
          aria-label={bag.label}
          className="inline-flex h-11 items-center gap-2 rounded-full pr-[15px] pl-[13px] text-ink no-underline ring-1 ring-line ring-inset hover:ring-ink"
        >
          <CartIcon size={20} />
          <span className="font-serif text-[22px] leading-none tabular-nums">{bag.count}</span>
        </A>
        {account ? (
          <A href={account.href} aria-label={account.label} className={iconButtonClass("hidden desktop:inline-flex")}>
            <PersonIcon size={21} />
          </A>
        ) : null}
        {end}
      </div>
    </header>
  );
}
