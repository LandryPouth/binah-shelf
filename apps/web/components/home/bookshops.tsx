import type { HomeStore } from "@binah/openapi-client";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { initialsOf } from "@/lib/initials";
import { routes } from "@/lib/navigation";
import { HomeError } from "./home-error";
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
 * « Les libraires » (board Main): real shops with copies in stock, at most 6, laid on the
 * shelf without a frame (`.k .scard`), four to a row on desktop as on the board. « Suivre »
 * is Phase 2: not shown. A shop is not a link until epic 03 builds its page (`/stores/<slug>`
 * is a 404 until then). No shop: the page leaves the section out. `null` (the API down):
 * the error state in the section's place.
 */
export function Bookshops({ stores }: { stores: HomeStore[] | null }) {
  const t = useTranslations("home.stores");
  if (stores === null)
    return (
      <section aria-labelledby="libraires" className="pb-20 desktop:pb-[110px]">
        <HomeError titleId="libraires" />
      </section>
    );
  return (
    <section aria-labelledby="libraires" className="pb-20 desktop:pb-[110px]">
      <SectionHead id="libraires" eyebrow={t("eyebrow")} title={t("title")} more={{ href: routes.stores, label: t("all") }} />
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-8 desktop:grid-cols-4 desktop:gap-x-6 desktop:gap-y-9">
        {stores.map((store) => (
          <li key={store.slug}>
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
          </li>
        ))}
      </ul>
    </section>
  );
}
