import type { BookCondition, SearchItem } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { buttonVariants } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { listingHref } from "@/lib/search";
import { eyebrowClass, sectionTitleClass } from "./section-head";

const factRow = "grid grid-cols-[96px_minmax(0,1fr)] gap-4 border-b border-line py-4 desktop:grid-cols-[120px_minmax(0,1fr)] desktop:gap-[18px]";
const factKey = "font-mono text-[12.5px] text-muted";

/**
 * « Le principe » (board Main): the explanation, shown on a real used copy in stock (its
 * photo or cover, condition, shop and price, « Voir ce livre »). « Les photos » appears only
 * when the copy has a photo. No used copy: the explanation alone, at the same height.
 */
export function Principle({ example }: { example: SearchItem | null }) {
  const t = useTranslations("home.principle");
  return (
    <section aria-labelledby="principe" className="py-20 desktop:py-[110px]">
      <div
        className={cn(
          "grid items-center gap-9 desktop:gap-14",
          example ? "desktop:grid-cols-2" : "desktop:min-h-[560px] desktop:grid-cols-[minmax(0,640px)] desktop:justify-center",
        )}
      >
        {example ? <ExampleCopy example={example} /> : null}
        <div>
          <p className={eyebrowClass}>{t("eyebrow")}</p>
          <h2 id="principe" className={cn("mt-3 text-ink", sectionTitleClass)}>
            {t.rich("title", { br: () => <br /> })}
          </h2>
          <p className="mt-5 max-w-[520px] text-[16.5px] text-ink-2">{t("body")}</p>
          {example ? <ExampleFacts example={example} /> : null}
        </div>
      </div>
    </section>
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
            <span className="font-mono">{formatXaf(example.priceXaf)}</span>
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
