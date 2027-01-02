"use client";

import { Button } from "@binah/ui/components/button";
import { type RatingTagName, SHOP_RATING_TAGS, type ShopRatingTag } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { sendRoom } from "@/components/disputes/dispute-reply";
import { useTrackLoading } from "@/lib/loading";
import { type OrderRating, sendReaderRating } from "@/lib/ratings";
import { SentTags } from "./rate-shop";
import { ratingTitleClass, SentLine, TagChips, useFirstRating, useRatingRefusal } from "./rating-parts";

/**
 * The shop's rating of the reader, on its handed-over parcel (story 18-04): tags only, never a star
 * nor words. Only the reader sees them, mixed with other shops'. Window over, nothing sent: no block.
 */
export function RateReader({ orderRef, buyerName, view: initial }: { orderRef: string; buyerName: string; view: OrderRating }) {
  const t = useTranslations("ratings.shop");
  const refusal = useRatingRefusal();
  const firstRating = useFirstRating(orderRef, "shop");
  const trackLoading = useTrackLoading();
  const id = useId();
  const [view, setView] = useState(initial);
  const [loaded] = useState(initial);
  const [tags, setTags] = useState<ShopRatingTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!view.mine && !view.open) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (tags.length === 0) return setError(t("none"));
    setError(null);
    setBusy(true);
    const outcome = await trackLoading(sendReaderRating(orderRef, tags));
    setBusy(false);
    if (outcome.ok) return setView(outcome.data);
    const first = await firstRating(outcome);
    if (first) return setView(first);
    setError(refusal(outcome));
  }

  return (
    <section data-slot="rate-reader" aria-labelledby={`${id}-title`} className="mt-8 border-y border-line py-7">
      <div className="max-w-[560px]">
        <h2 id={`${id}-title`} className={ratingTitleClass}>
          {t("title", { name: buyerName })}
        </h2>
        {view.mine ? (
          <>
            <div className="mt-3">
              <SentLine justSent={view !== loaded} />
            </div>
            <SentTags tags={view.mine.tags as RatingTagName[]} />
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <p className="mt-3 text-[15px] text-ink-2">{t("sentence")}</p>
            <div className="mt-5">
              <TagChips tags={SHOP_RATING_TAGS} value={tags} onChange={setTags} labelledBy={`${id}-title`} />
            </div>
            {error ? (
              <p role="alert" className="mt-3 text-[14px] text-accent-strong">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="ink" disabled={busy} className={`mt-5 h-12 w-full px-6 desktop:w-auto ${sendRoom}`}>
              {t("send")}
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
