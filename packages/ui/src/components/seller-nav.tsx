import type { ReactNode } from "react";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Logo } from "./logo.tsx";
import { PlusIcon } from "./nav-icons.tsx";
import { Signet, currentAttr, barLinkClass, countPillClass, signetLabelClass } from "./signet.tsx";
import { navLinkClass } from "./top-nav.tsx";

/**
 * The seller's top bar (board `SellerNav`, "signet" version of 27/11): logo with the shop name over "Espace
 * vendeur", the five seller sections (desktop), "Ajouter un livre" and "Voir ma
 * boutique". The shop name and the account avatar come with shops and
 * authentication (epics 02–03): until then the bar says "Espace vendeur" alone.
 */
export type SellerNavItem = {
  key: string;
  href: string;
  label: string;
  /** Shown as an accent pill when above 0 (parcels to prepare). */
  count?: number;
  /** Accessible name of the pill, e.g. "3 à préparer". */
  countLabel?: string;
};
type Target = { href: string; label: string };

export type SellerNavProps = {
  home: Target;
  /** "Espace vendeur". */
  spaceLabel: string;
  storeName?: string;
  items: SellerNavItem[];
  active?: string;
  /** The URL's path: `aria-current` says "page" only on the item's own page. */
  currentPath?: string;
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
  currentPath,
  navLabel,
  addBook,
  storefront,
  end,
  linkAs: A = "a",
}: SellerNavProps) {
  return (
    <header data-slot="seller-nav" className="sticky top-0 z-50 border-b border-line bg-paper/75 backdrop-blur-lg">
      <div className="mx-auto flex h-15 max-w-[1320px] items-center gap-2.5 px-[18px] desktop:h-[70px] desktop:gap-4 desktop:px-10">
        <A href={home.href} aria-label={home.label} className={cn("flex min-h-11 items-center gap-2.5 rounded-full text-ink no-underline", focusRing)}>
          <Logo size={34} variant="mark" />
          <span className="flex flex-col leading-[1.05]">
            <span className="font-serif text-[22px]">{storeName ?? spaceLabel}</span>
            {storeName ? (
              <span className="text-[11.5px] font-medium tracking-[0.1em] text-muted uppercase">{spaceLabel}</span>
            ) : null}
          </span>
        </A>
        <nav aria-label={navLabel} className="ml-[18px] hidden h-full items-stretch desktop:flex">
          {items.map((item) => {
            const on = item.key === active;
            return (
              <A key={item.key} href={item.href} className={barLinkClass(on)} aria-current={currentAttr(on, item.href, currentPath)}>
                {on ? <Signet /> : null}
                <span className={signetLabelClass(on)}>{item.label}</span>{" "}
                {item.count && item.count > 0 ? (
                  <span role="img" aria-label={item.countLabel} className={countPillClass}>
                    {item.count}
                  </span>
                ) : null}
              </A>
            );
          })}
        </nav>
        <div className="flex-1" />
        {storefront ? (
          <A href={storefront.href} className={cn(navLinkClass(false), "hidden desktop:inline-flex")}>
            {storefront.label}
          </A>
        ) : null}
        <A
          href={addBook.href}
          className={cn(
            "inline-flex h-11 items-center gap-2 rounded-full bg-accent px-4 text-[13.5px] font-medium text-surface no-underline",
            "hover:bg-accent-strong",
            focusRing,
          )}
        >
          <PlusIcon />
          <span className="hidden desktop:inline">{addBook.label}</span>
          <span className="desktop:hidden">{addBook.shortLabel}</span>
        </A>
        {end}
      </div>
    </header>
  );
}
