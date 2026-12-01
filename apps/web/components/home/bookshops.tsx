import type { HomeStore } from "@binah/openapi-client";
import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { initialsOf } from "@/lib/initials";
import { routes } from "@/lib/navigation";
import { HomeError } from "./home-error";
import { placeholder } from "./placeholder";
import { SectionHead } from "./section-head";

/** Illustration colours only (tokens.md): the storefront's spines and the shop's initials. */
const SPINE_COLOURS = ["bg-illustration-rose", "bg-illustration-indigo", "bg-mist", "bg-sky", "bg-illustration-sage", "bg-accent-deep"] as const;
const FRONTS = ["bg-accent-soft", "bg-ok-soft", "bg-mist", "bg-phase2-soft"] as const;
const SPINE_HEIGHTS = ["h-[70px]", "h-[94px]", "h-[82px]", "h-[104px]", "h-[76px]", "h-[88px]", "h-[98px]", "h-[72px]", "h-[86px]"] as const;

function hash(text: string): number {
  let h = 0;
  for (const char of text) h = (h * 31 + char.codePointAt(0)!) >>> 0;
  return h;
}

/**
 * The columns the shops' last row leaves free (2 to a row on a phone, 4 on desktop), which
 * the bookshops' tile takes, so the grid never ends half way. Full classes, for Tailwind.
 */
const TILE_SPAN = {
  mobile: ["hidden", "col-span-1", "col-span-2"],
  desktop: ["desktop:hidden", "desktop:block desktop:col-span-1", "desktop:block desktop:col-span-2", "desktop:block desktop:col-span-3"],
} as const;

export function tileSpan(shops: number): { mobile: number; desktop: number } {
  return { mobile: (2 - (shops % 2)) % 2, desktop: (4 - (shops % 4)) % 4 };
}

/** The shop's slug picks its drawing, so a shop looks the same on every visit. Decoration, not data. */
function Storefront({ slug }: { slug: string }) {
  const seed = hash(slug);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-[120px] items-end gap-[5px] overflow-hidden border-b-8 border-ink px-[18px] desktop:h-[150px]",
        FRONTS[seed % FRONTS.length],
      )}
    >
      {SPINE_HEIGHTS.map((_, index) => (
        <span
          key={index}
          className={cn(
            "w-5 shrink-0 rounded-t-cover-spine ring-1 ring-ink/50 ring-inset transition-transform duration-200 motion-safe:group-hover:-translate-y-1.5",
            SPINE_HEIGHTS[(index + seed) % SPINE_HEIGHTS.length],
            SPINE_COLOURS[(index + seed) % SPINE_COLOURS.length],
          )}
        />
      ))}
    </div>
  );
}

/**
 * « Les libraires » (board Main): real shops with copies in stock, at most 6 (the day's
 * turn, chosen by the API), laid on the shelf without a frame (`.k .scard`), four to a row
 * on desktop as on the board. « Suivre » is Phase 2: not shown. A shop is not a link until
 * epic 03 builds its page (`/stores/<slug>` is a 404 until then). The last row, when the
 * shops do not fill it, ends with a tile inviting bookshops (« Ouvrir ma boutique »). No
 * shop: the page leaves the section out. `null` (the API down): the error state in the
 * section's place.
 */
export function Bookshops({ stores }: { stores: HomeStore[] | null }) {
  if (stores === null)
    return (
      <BookshopsSection>
        <HomeError titleId="libraires" />
      </BookshopsSection>
    );
  const span = tileSpan(stores.length);
  return (
    <BookshopsSection head>
      <ul className={grid}>
        {stores.map((store) => (
          <li key={store.slug}>
            <Shop store={store} />
          </li>
        ))}
        {span.mobile + span.desktop > 0 ? (
          <li data-slot="shops-invite" className={cn(TILE_SPAN.mobile[span.mobile], TILE_SPAN.desktop[span.desktop])}>
            <ShopTile />
          </li>
        ) : null}
      </ul>
    </BookshopsSection>
  );
}

/** While the home's data loads: the section's head and a row of shops drawn as placeholders. */
export function BookshopsLoading() {
  const t = useTranslations("home");
  return (
    <BookshopsSection head>
      <output className={grid}>
        <span className="sr-only">{t("loading")}</span>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} aria-hidden="true" data-slot="placeholder" className={cn(index > 1 && "hidden desktop:block")}>
            <div className={cn("h-[120px] desktop:h-[150px]", placeholder)} />
            <div className="flex items-center gap-2.5 pt-4">
              <span className={cn("size-9 shrink-0 rounded-full", placeholder)} />
              <span className={cn("h-3 w-3/5 rounded-full", placeholder)} />
            </div>
          </div>
        ))}
      </output>
    </BookshopsSection>
  );
}

const grid = "grid grid-cols-2 gap-x-3.5 gap-y-8 desktop:grid-cols-4 desktop:gap-x-6 desktop:gap-y-9";

function BookshopsSection({ head = false, children }: { head?: boolean; children: ReactNode }) {
  const t = useTranslations("home.stores");
  return (
    <section aria-labelledby="libraires" className="pb-20 desktop:pb-[110px]">
      {head ? <SectionHead id="libraires" eyebrow={t("eyebrow")} title={t("title")} more={{ href: routes.stores, label: t("all") }} /> : null}
      {children}
    </section>
  );
}

function Shop({ store }: { store: HomeStore }) {
  const t = useTranslations("home.stores");
  return (
    <div data-slot="shop" className="group text-ink">
      <Storefront slug={store.slug} />
      <div className="flex items-center gap-2.5 pt-4">
        <span aria-hidden="true" className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-sky text-[13px] font-semibold text-ink">
          {initialsOf(store.name)}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{store.name}</span>
          <span className="block text-[12.5px] text-muted">{store.district}</span>
        </span>
      </div>
      <p className="mt-2.5 font-mono text-[13px] text-ink">{t("count", { count: store.inStock })}</p>
    </div>
  );
}

/**
 * The free end of the last row: an empty storefront (its shelf outlined, no books) and the
 * invitation to open a shop. An action, never a made-up shop.
 */
function ShopTile() {
  const t = useTranslations("home.stores.tile");
  return (
    <div className="text-ink">
      <div aria-hidden="true" className="flex h-[120px] flex-col border-b-8 border-ink desktop:h-[150px]">
        <div className="flex-1 border-[1.5px] border-b-0 border-dashed border-muted" />
      </div>
      <div className="pt-4">
        <p className="font-mono text-xs text-muted">{t("label")}</p>
        <p className="mt-1 font-serif text-[22px] leading-tight desktop:text-[26px]">{t("title")}</p>
        <p className="mt-1.5 hidden max-w-[420px] text-[13.5px] text-muted desktop:block">{t("body")}</p>
        <Link
          href={routes.seller}
          className={buttonVariants({ variant: "ink", className: "mt-3 h-11 px-4 text-[13.5px] no-underline desktop:h-[46px] desktop:px-[22px] desktop:text-[14.5px]" })}
        >
          {t("action")}
        </Link>
      </div>
    </div>
  );
}
