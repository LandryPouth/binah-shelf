"use client";

import { Button } from "@binah/ui/components/button";
import { ShelfArt } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useTrackLoading } from "@/lib/loading";
import { moreStoreRatings, type StoreRatings } from "@/lib/ratings";
import { HideComment } from "./hide-comment";
import { TagCounts, useFocusWhen } from "./rating-parts";
import { RatingRow } from "./rating-row";

type Summary = Pick<StoreRatings, "summary" | "tags">;

/** « 4,4 sur 5 · 3 lecteurs » and the tags; from 1 to 2 readers, from when the stars appear. */
export function RatingSummary({ summary, tags }: Summary) {
  const t = useTranslations("ratings.store");
  return (
    <div>
      {summary ? (
        <p className="font-serif text-[30px] leading-tight text-ink">{t("summary", { mean: summary.mean, count: summary.raters })}</p>
      ) : (
        <p className="text-[15px] text-ink-2">{t("underThree")}</p>
      )}
      <TagCounts tags={tags} className="mt-4" />
    </div>
  );
}

/**
 * « Avis des lecteurs » on a shop's public page (story 18-04), under its shelf: the summary beside
 * the comments on a computer, above them on a phone. `admin`: « Masquer » on each comment.
 */
export function StoreRatingsSection({ slug, storeName, initial, admin, now }: { slug: string; storeName: string; initial: StoreRatings; admin: boolean; now: string }) {
  const t = useTranslations("ratings.store");
  const tRatings = useTranslations("ratings");
  const trackLoading = useTrackLoading();
  const [items, setItems] = useState(initial.items);
  const [next, setNext] = useState(initial.next);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(0);
  // « Masquer » leaves with its comment: the section's title takes the focus.
  const title = useFocusWhen<HTMLHeadingElement>(hidden);
  const empty = items.length === 0 && !next;
  const none = empty && !initial.summary;

  async function more() {
    if (busy || !next) return;
    setBusy(true);
    const page = await trackLoading(moreStoreRatings(slug, next));
    setBusy(false);
    if (!page) return void toast.error(tRatings("failed"));
    setItems((shown) => [...shown, ...page.items.filter((item) => !shown.some((other) => other.id === item.id))]);
    setNext(page.next);
  }

  return (
    <section data-slot="store-ratings" aria-labelledby="store-ratings" className="pt-16 desktop:pt-[70px]">
      <h2 ref={title} id="store-ratings" tabIndex={-1} className="outline-none font-serif text-[30px] leading-tight font-normal text-ink desktop:text-[40px]">
        {t("title")}
      </h2>
      {none ? (
        <>
          <ShelfArt empty />
          <p className="mt-4 max-w-[440px] text-[15px] text-ink-2">{t("none")}</p>
        </>
      ) : (
        <div className="mt-6 grid gap-8 desktop:grid-cols-[340px_minmax(0,1fr)] desktop:items-start desktop:gap-14">
          <div className="border-t-2 border-ink pt-4.5">
            <RatingSummary summary={initial.summary} tags={initial.tags} />
          </div>
          <div className="min-w-0">
            {empty ? (
              <p className="text-[15px] text-ink-2">{t("noComment")}</p>
            ) : (
              <>
                <ul className="border-t border-line">
                  {items.map((rating) => (
                    <RatingRow key={rating.id} rating={rating} now={now} answerLabel={t("answer", { shop: storeName })}>
                      {admin ? (
                        <HideComment
                          ratingId={rating.id}
                          onHidden={() => {
                            setItems((shown) => shown.filter((item) => item.id !== rating.id));
                            setHidden((count) => count + 1);
                          }}
                        />
                      ) : null}
                    </RatingRow>
                  ))}
                </ul>
                {next ? (
                  <Button type="button" variant="outline" className="mt-6 h-11.5 rounded-full px-5.5" disabled={busy} onClick={more}>
                    {t("more")}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
