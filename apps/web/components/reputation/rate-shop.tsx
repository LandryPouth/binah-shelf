"use client";

import { Button } from "@binah/ui/components/button";
import { FieldLegend, FieldSet } from "@binah/ui/components/field";
import { Label } from "@binah/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@binah/ui/components/radio-group";
import { RATING_RULES, type RatingTagName, READER_RATING_TAGS, type ReaderRatingTag, tidyRatingText } from "@binah/shared";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";
import { sendRoom } from "@/components/disputes/dispute-reply";
import { useFormat } from "@/lib/format";
import { useTrackLoading } from "@/lib/loading";
import { type OrderRating, sendShopRating } from "@/lib/ratings";
import { RatingText, ratingTitleClass, SentLine, Star, Stars, TagChips, textTooLong, useFirstRating, useRatingRefusal } from "./rating-parts";

const STARS = Array.from({ length: RATING_RULES.starsMax }, (_, index) => index + RATING_RULES.starsMin);

/**
 * The reader's rating of the shop, on their handed-over order (story 18-04): stars, tags and a few
 * words, final once sent. Then what was sent and when it becomes public. Nothing here says whether
 * the shop has rated. Window over and nothing sent: no block.
 */
export function RateShop({ orderRef, storeName, view: initial }: { orderRef: string; storeName: string; view: OrderRating }) {
  const t = useTranslations("ratings.reader");
  const [view, setView] = useState(initial);
  const [loaded] = useState(initial);
  const titleId = useId();
  if (!view.mine && !view.open) return null;
  return (
    <section data-slot="rate-shop" aria-labelledby={titleId} className="mb-7 border-y border-line py-7">
      <div className="max-w-[560px]">
        <h2 id={titleId} className={ratingTitleClass}>
          {t("title", { shop: storeName })}
        </h2>
        {view.mine ? <Sent mine={view.mine} justSent={view !== loaded} /> : <RateForm orderRef={orderRef} view={view} onSent={setView} />}
      </div>
    </section>
  );
}

function RateForm({ orderRef, view, onSent }: { orderRef: string; view: OrderRating; onSent: (view: OrderRating) => void }) {
  const t = useTranslations("ratings.reader");
  const tRatings = useTranslations("ratings");
  const format = useFormat();
  const refusal = useRatingRefusal();
  const firstRating = useFirstRating(orderRef, "reader");
  const trackLoading = useTrackLoading();
  const id = useId();
  const [stars, setStars] = useState<number | null>(null);
  const [tags, setTags] = useState<ReaderRatingTag[]>([]);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<{ stars?: string; comment?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || textTooLong(comment)) return;
    if (stars === null) return setErrors({ stars: t("noStar") });
    setErrors({});
    setBusy(true);
    const text = tidyRatingText(comment);
    const outcome = await trackLoading(sendShopRating(orderRef, { stars, tags, ...(text ? { comment: text } : {}) }));
    setBusy(false);
    if (outcome.ok) return onSent(outcome.data);
    const first = await firstRating(outcome);
    if (first) return onSent(first);
    const sentence = refusal(outcome);
    if (sentence) setErrors(outcome.contact ? { comment: sentence } : { form: sentence });
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="mt-3 text-[15px] text-ink-2">{t("sentence", { date: format.weekdayInSentence(view.until ?? ""), name: view.signature ?? tRatings("anonymous") })}</p>
      <FieldSet className="mt-6 gap-0">
        <FieldLegend variant="label" className="mb-1 text-[13px] text-ink-2">
          {tRatings("starsLegend")}
        </FieldLegend>
        <RadioGroup value={stars === null ? "" : String(stars)} onValueChange={(value) => setStars(Number(value))} aria-label={tRatings("starsLegend")} className="flex w-fit gap-1">
          {STARS.map((n) => (
            <Label key={n} className="relative flex size-11 cursor-pointer items-center justify-center rounded-full has-focus-visible:ring-2 has-focus-visible:ring-ring/50">
              {/* The radio fills its 44 px star, unseen: a real target, its hit area not spilling on the next one. */}
              <RadioGroupItem value={String(n)} aria-label={tRatings("starsValue", { n })} className="absolute inset-0 size-full opacity-0 after:hidden" />
              <Star filled={stars !== null && n <= stars} className="size-8" />
            </Label>
          ))}
        </RadioGroup>
        {errors.stars ? (
          <p role="alert" className="mt-1.5 text-[13px] text-accent-strong">
            {errors.stars}
          </p>
        ) : null}
      </FieldSet>
      <div className="mt-5">
        <p id={`${id}-tags`} className="mb-2 text-[13px] text-ink-2">
          {tRatings("tagsLegend")}
        </p>
        <TagChips tags={READER_RATING_TAGS} value={tags} onChange={setTags} labelledBy={`${id}-tags`} />
      </div>
      <div className="mt-5">
        <RatingText id={`${id}-comment`} label={t("comment")} hint={t("commentHint")} value={comment} onChange={setComment} error={errors.comment} />
      </div>
      {errors.form ? (
        <p role="alert" className="mt-4 text-[14px] text-accent-strong">
          {errors.form}
        </p>
      ) : null}
      <Button type="submit" variant="ink" disabled={busy || textTooLong(comment)} className={`mt-5 h-12 w-full px-6 desktop:w-auto ${sendRoom}`}>
        {t("send")}
      </Button>
      <p className="mt-2.5 text-[12.5px] text-muted">{t("final")}</p>
    </form>
  );
}

/** What the reader sent, and when it is public. */
function Sent({ mine, justSent }: { mine: NonNullable<OrderRating["mine"]>; justSent: boolean }) {
  const t = useTranslations("ratings.reader");
  const format = useFormat();
  return (
    <div className="mt-3">
      <SentLine justSent={justSent} />
      {mine.stars !== null ? (
        <div className="mt-3">
          <Stars value={mine.stars} />
        </div>
      ) : null}
      <SentTags tags={mine.tags as RatingTagName[]} />
      {mine.comment ? <p className="mt-3 text-[15px] break-words whitespace-pre-line text-ink">{mine.comment}</p> : null}
      {mine.reply ? <Reply>{mine.reply}</Reply> : null}
      <p className="mt-4 text-[13.5px] text-muted">{mine.published ? t("published", { date: format.weekdayInSentence(mine.publishAt) }) : t("waiting", { date: format.weekdayInSentence(mine.publishAt) })}</p>
      {mine.hidden ? <p className="mt-2 text-[13.5px] text-muted">{t("hidden")}</p> : null}
    </div>
  );
}

function Reply({ children }: { children: ReactNode }) {
  return <p className="mt-3 border-l-2 border-ink pl-3.5 text-[14.5px] break-words whitespace-pre-line text-ink-2">{children}</p>;
}

/** The tags a side sent, read back. */
export function SentTags({ tags }: { tags: RatingTagName[] }) {
  const t = useTranslations("ratings");
  if (tags.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {tags.map((tag) => (
        <li key={tag} className="rounded-full bg-surface px-3.5 py-1.5 text-[13.5px] text-ink-2 shadow-line">
          {t(`tags.${tag}`)}
        </li>
      ))}
    </ul>
  );
}
