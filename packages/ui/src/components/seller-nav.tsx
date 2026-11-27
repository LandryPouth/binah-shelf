import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";
import { PlusIcon } from "./nav-icons.tsx";
import { navLinkClass } from "./top-nav.tsx";

/**
 * The seller's top bar (board `SellerNav`): logo with the shop name over "Espace
 * vendeur", the five seller sections (desktop), "Ajouter un livre" and "Voir ma
 * boutique". The shop name and the account avatar come with shops and
 * authentication (epics 02–03): until then the bar says "Espace vendeur" alone.
 */
export type SellerNavItem = { key: string; href: string; label: string; badge?: number };
type Target = { href: string; label: string };

export type SellerNavProps = {
  home: Target;
  /** "Espace vendeur". */
  spaceLabel: string;
  storeName?: string;
  items: SellerNavItem[];
  active?: string;
  navLabel: string;
  /** `label` on desktop, `shortLabel` on mobile ("Ajouter un livre" / "Ajouter"). */
  addBook: Target & { shortLabel: string };
  /** The public shop page, once the shop exists. */
  storefront?: Target;
  end?: ReactNode;
  linkAs?: LinkComponent;
};

export function SellerNav({
  home,
  spaceLabel,
  storeName,
  items,
  active,
  navLabel,
  addBook,
  storefront,
  end,
  linkAs: A = "a",
}: SellerNavProps) {
  return (
    <header data-slot="seller-nav" className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:h-[70px] desktop:gap-5 desktop:px-10">
        <A href={home.href} aria-label={home.label} className="flex min-h-11 items-center gap-2.5 text-ink no-underline">
          <Logo size={36} variant="mark" />
          <span className="flex flex-col leading-[1.05]">
            <span className="font-serif text-[22px]">{storeName ?? spaceLabel}</span>
            {storeName ? <span className="text-[11.5px] text-muted">{spaceLabel}</span> : null}
          </span>
        </A>
        <nav aria-label={navLabel} className="ml-[22px] hidden gap-0.5 desktop:flex">
          {items.map((item) => (
            <A
              key={item.key}
              href={item.href}
              className={navLinkClass(item.key === active)}
              aria-current={item.key === active ? "page" : undefined}
            >
              {item.label}
              {item.badge ? (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-semibold text-surface">
                  {item.badge}
                </span>
              ) : null}
            </A>
          ))}
        </nav>
        <div className="flex-1" />
        <A
          href={addBook.href}
          className={cn(
            "inline-flex h-12 items-center gap-2 rounded-full bg-accent px-4 text-[13.5px] font-medium text-surface no-underline",
            "hover:bg-accent-strong desktop:h-[38px]",
          )}
        >
          <PlusIcon />
          <span className="hidden desktop:inline">{addBook.label}</span>
          <span className="desktop:hidden">{addBook.shortLabel}</span>
        </A>
        {storefront ? (
          <A href={storefront.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
            {storefront.label}
          </A>
        ) : null}
        {end}
      </div>
    </header>
  );
}
