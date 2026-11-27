import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";
import { CartIcon, SearchIcon, ShelfIcon } from "./nav-icons.tsx";

/**
 * The reader's top bar (board `Nav`): logo, main links (desktop), "Vendre sur Binah
 * Shelf", search (mobile), shelf (desktop) and the cart button with its count.
 * Presentational: the app passes the hrefs, the translated labels and the active
 * link. Account items arrive with authentication (epic 02) through `end`.
 */
export type TopNavLink = { key: string; href: string; label: string };
type Target = { href: string; label: string };

export type TopNavProps = {
  home: Target;
  links: TopNavLink[];
  active?: string;
  /** Accessible name of the main `<nav>`. */
  navLabel: string;
  sell: Target;
  search: Target;
  shelf: Target;
  /** `label` is the accessible name and receives the count, e.g. "Panier, 2 livres". */
  cart: Target & { count: number };
  end?: ReactNode;
  linkAs?: LinkComponent;
};

export const navLinkClass = (on: boolean) =>
  cn(
    "inline-flex h-[38px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-2 no-underline",
    "hover:bg-ink/6 hover:text-ink",
    on && "bg-ink/7 text-ink",
  );

export function TopNav({ home, links, active, navLabel, sell, search, shelf, cart, end, linkAs: A = "a" }: TopNavProps) {
  return (
    <header data-slot="top-nav" className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:h-[70px] desktop:gap-5 desktop:px-10">
        <A href={home.href} aria-label={home.label} className="flex min-h-11 items-center text-ink no-underline">
          <Logo size={36} />
        </A>
        <nav aria-label={navLabel} className="ml-[18px] hidden gap-0.5 desktop:flex">
          {links.map((link) => (
            <A
              key={link.key}
              href={link.href}
              className={navLinkClass(link.key === active)}
              aria-current={link.key === active ? "page" : undefined}
            >
              {link.label}
            </A>
          ))}
        </nav>
        <div className="flex-1" />
        <A href={sell.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
          {sell.label}
        </A>
        <A href={search.href} aria-label={search.label} className={iconButtonClass("desktop:hidden")}>
          <SearchIcon size={21} />
        </A>
        <A href={shelf.href} aria-label={shelf.label} className={iconButtonClass("hidden desktop:inline-flex")}>
          <ShelfIcon size={21} />
        </A>
        <A
          href={cart.href}
          aria-label={cart.label}
          className="inline-flex h-12 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium text-ink no-underline ring-1 ring-line ring-inset hover:bg-surface desktop:h-[38px]"
        >
          <CartIcon size={18} />
          <span className="font-mono">{cart.count}</span>
        </A>
        {end}
      </div>
    </header>
  );
}

export const iconButtonClass = (extra?: string) =>
  cn(
    "inline-flex size-11 items-center justify-center rounded-full text-ink no-underline hover:bg-ink/6",
    extra,
  );
