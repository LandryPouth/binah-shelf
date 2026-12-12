import type { BookCondition, SearchItem } from "@binah/openapi-client";

import { BookCover } from "@binah/ui/components/book-cover";
import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { listingHref } from "@/lib/search";
import { placeholder } from "./placeholder";
import { eyebrowClass, sectionTitleClass } from "./section-head";
import { useFormat } from "@/lib/format";

const factRow = "grid grid-cols-[96px_minmax(0,1fr)] gap-4 border-b border-line py-4 desktop:grid-cols-[120px_minmax(0,1fr)] desktop:gap-[18px]";
const factKey = "font-mono text-[12.5px] text-muted";

/**
 * « Le principe » (board Main): the explanation, shown on a real used copy in stock (its
 * photo or cover, condition, shop and price, « Voir ce livre »). « Les photos » appears only
 * when the copy has a photo. No used copy (or the API down): the explanation alone, at the
 * same height. While the data loads (`loading`): the example's cover and facts as placeholders.
 */
export function Principle({ example, loading = false }: { example: SearchItem | null; loading?: boolean }) {
  const t = useTranslations("home.principle");
  const shown = example !== null || loading;
  return (
    <section aria-labelledby="principe" className="py-20 desktop:py-[110px]">
      <div
        className={cn(
          "grid items-center gap-9 desktop:gap-14",
          shown ? "desktop:grid-cols-2" : "desktop:min-h-[560px] desktop:grid-cols-[minmax(0,640px)] desktop:justify-center",
        )}
      >
        {example ? <ExampleCopy example={example} /> : loading ? <ExampleLoading /> : null}
        <div>
          <p className={eyebrowClass}>{t("eyebrow")}</p>
          <h2 id="principe" className={cn("mt-3 text-ink", sectionTitleClass)}>
            {t.rich("title", { br: () => <br /> })}
          </h2>
          <p className="mt-5 max-w-[520px] text-[16.5px] text-ink-2">{t("body")}</p>
          {example ? <ExampleFacts example={example} /> : loading ? <FactsLoading /> : null}
        </div>
      </div>
    </section>
  );
}

function ExampleLoading() {
  const t = useTranslations("home");
  return (
    <output className="mx-auto block w-full max-w-[240px] desktop:max-w-[360px]">
      <span className="sr-only">{t("loading")}</span>
      <div aria-hidden="true" data-slot="placeholder" className={cn("aspect-[2/3] w-full rounded-r-cover", placeholder)} />
    </output>
  );
}

/** The facts' rows, drawn empty while the example loads (same rules as the real ones). */
function FactsLoading() {
  return (
    <div aria-hidden="true" className="mt-[30px] border-t-2 border-ink">
      {[0, 1, 2].map((row) => (
        <div key={row} className={factRow}>
          <span className={cn("h-3 w-16 rounded-full", placeholder)} />
          <span className={cn("h-3 w-3/5 rounded-full", placeholder)} />
        </div>
      ))}
      <div className={cn("mt-[26px] h-12 w-36 rounded-button desktop:h-[46px]", placeholder)} />
    </div>
  );
}

function ExampleCopy({ example }: { example: SearchItem }) {
  const t = useTranslations("home.principle");
  const photo = example.photoUrl ? { src: example.photoUrl, alt: t("photoAlt") } : undefined;
  return (
    <div className="relative mx-auto w-full max-w-[240px] desktop:max-w-[360px]">
      <BookCover title={example.book.title} author={example.book.author} photo={photo} className="w-full" />
      {photo ? (
        <span className="absolute top-4 left-4 rounded-full px-3 py-1 text-xs text-paper glass-dark">{t("photoTag")}</span>
      ) : null}
    </div>
  );
}

function ExampleFacts({ example }: { example: SearchItem }) {
  const format = useFormat();
  const t = useTranslations("home.principle");
  const book = useTranslations("book");
  return (
    <>
      <dl className="mt-[30px] border-t-2 border-ink">
        <div className={factRow}>
          <dt className={factKey}>{t("condition")}</dt>
          <dd>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs", example.condition === "NEW" ? "bg-ok-soft text-ok" : "bg-mist text-ink-2")}>
              {book(`conditions.${example.condition satisfies BookCondition}`)}
            </span>
          </dd>
        </div>
        {example.photoUrl ? (
          <div className={factRow}>
            <dt className={factKey}>{t("photos")}</dt>
            <dd className="text-[14.5px] text-ink">{t("photosValue")}</dd>
          </div>
        ) : null}
        <div className={factRow}>
          <dt className={factKey}>{t("store")}</dt>
          <dd className="text-[14.5px] text-ink">
            <b className="font-semibold">{example.store.name}</b> · {example.book.title} ·{" "}
            <span className="font-mono">{format.price(example.priceXaf)}</span>
          </dd>
        </div>
      </dl>
      <Link
        href={listingHref(example.book.slug, example.listingId)}
        className={buttonVariants({ variant: "ink", className: "mt-[26px] h-12 px-[22px] text-[14.5px] no-underline desktop:h-[46px]" })}
      >
        {t("open")}
      </Link>
    </>
  );
}
