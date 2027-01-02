"use client";

import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { RATING_RULES, type RatingTagName, tidyRatingText } from "@binah/shared";
import { cn } from "@binah/ui/lib/utils";
import { StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { type OrderRating, type RatingOutcome, type RatingSide, type RatingTagCount, rereadOrderRating } from "@/lib/ratings";
import { useRefreshWithLoading } from "@/lib/loading";

/** The pieces every rating screen of story 18-04 draws: the stars, the tags, a public text, a refusal. */

export const ratingTitleClass = "font-serif text-[26px] leading-[1.1] font-normal text-ink desktop:text-[30px]";

/** One star, filled up to the note: ink, never the accent colour. */
export function Star({ filled, className }: { filled: boolean; className?: string }) {
  return <StarIcon aria-hidden="true" strokeWidth={1.6} className={cn("size-4 text-ink", filled && "fill-ink", className)} />;
}

/**
 * For a line to focus (`tabIndex={-1}`) once `when` becomes true: the button that had the focus has
 * just left the page, and the focus would fall back to its top with nothing read.
 */
export function useFocusWhen<T extends HTMLElement>(when: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (when) ref.current?.focus();
  }, [when]);
  return ref;
}

/** « Avis envoyé. », focused when it has just been sent. */
export function SentLine({ justSent }: { justSent: boolean }) {
  const t = useTranslations("ratings");
  const ref = useFocusWhen<HTMLParagraphElement>(justSent);
  return (
    <p ref={ref} tabIndex={-1} className="text-[15px] font-medium text-ink outline-none">
      {t("sent")}
    </p>
  );
}

/** A note as icons, always with its words (« 4 sur 5 »). */
export function Stars({ value }: { value: number }) {
  const t = useTranslations("ratings");
  return (
    <p className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
      <span className="flex gap-0.5">
        {Array.from({ length: RATING_RULES.starsMax }, (_, index) => (
          <Star key={index} filled={index < value} />
        ))}
      </span>
      <span>{t("starsValue", { n: value })}</span>
    </p>
  );
}

/** The tags a side may tick, as 44 px chips that wrap. */
export function TagChips<T extends RatingTagName>({ tags, value, onChange, labelledBy }: { tags: readonly T[]; value: T[]; onChange: (value: T[]) => void; labelledBy: string }) {
  const t = useTranslations("ratings");
  return (
    <ToggleGroup type="multiple" value={value} onValueChange={(next) => onChange(next as T[])} aria-labelledby={labelledBy} spacing={2} className="w-full flex-wrap">
      {tags.map((tag) => (
        <ToggleGroupItem
          key={tag}
          value={tag}
          className="h-11 rounded-full bg-surface px-4 text-[14px] text-ink-2 shadow-line data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:shadow-none hover:data-[state=on]:bg-ink-2"
        >
          {t(`tags.${tag as RatingTagName}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Tags with how many times each was given, one line each. */
export function TagCounts({ tags, className }: { tags: RatingTagCount[]; className?: string }) {
  const t = useTranslations("ratings");
  if (tags.length === 0) return null;
  return (
    <ul className={cn("text-[15px] text-ink", className)}>
      {tags.map(({ tag, count }) => (
        <li key={tag} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
          <span>{t(`tags.${tag as RatingTagName}`)}</span>
          <span className="text-muted">{count}</span>
        </li>
      ))}
    </ul>
  );
}

/** A public text's length, counted as the API counts: tidied, in code points. */
const textLength = (value: string) => Array.from(tidyRatingText(value)).length;

/** Over the bound: said under the field, and not sent. */
export const textTooLong = (value: string) => textLength(value) > RATING_RULES.textMax;

/** A text that will be public (the comment, the shop's answer): its hint, its count, its refusal. */
export function RatingText({ id, label, hint, value, onChange, error }: { id: string; label: string; hint?: ReactNode; value: string; onChange: (value: string) => void; error?: string | null }) {
  const t = useTranslations("ratings");
  const count = textLength(value);
  const over = textTooLong(value);
  const said = over ? t("tooLong", { max: RATING_RULES.textMax }) : error;
  return (
    <div>
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
      <Textarea id={id} rows={4} value={value} aria-invalid={said ? true : undefined} aria-describedby={`${id}-hint`} onChange={(event) => onChange(event.target.value)} />
      <div className="mt-1.5 flex items-start justify-between gap-4 text-[12.5px] text-muted">
        <p id={`${id}-hint`}>{hint}</p>
        <p className={cn("shrink-0", over && "text-accent-strong")}>{t("count", { count, max: RATING_RULES.textMax })}</p>
      </div>
      {said ? (
        <p role="alert" className="mt-1.5 text-[13px] text-accent-strong">
          {said}
        </p>
      ) : null}
    </div>
  );
}

/** The sentence of a refused write: the 14-02 guard's reason, an API code of `errors`, or the sending's failure. */
export function useRatingRefusal() {
  const t = useTranslations("ratings");
  const tRoot = useTranslations();
  const refresh = useRefreshWithLoading();
  return useCallback(
    (outcome: Exclude<RatingOutcome<unknown>, { ok: true }>): string | null => {
      if (outcome.signedOut) {
        refresh();
        return null;
      }
      if (outcome.contact) return t(`contact.${outcome.contact.slice("contact:".length)}`);
      if (outcome.code && tRoot.has(`errors.${outcome.code}`)) return tRoot(`errors.${outcome.code}`);
      return t("failed");
    },
    [t, tRoot, refresh],
  );
}

/**
 * « Already sent » (another tab, a replay): the order's rating is read again, and the first one is
 * what the page shows, said in a toast. Null for any other refusal, or when it cannot be read.
 */
export function useFirstRating(orderRef: string, side: RatingSide) {
  const t = useTranslations("errors");
  return useCallback(
    async (outcome: Exclude<RatingOutcome<unknown>, { ok: true }>): Promise<OrderRating | null> => {
      if (outcome.code !== "RATING_ALREADY_SENT") return null;
      const view = await rereadOrderRating(orderRef, side);
      if (!view?.mine) return null;
      toast.error(t("RATING_ALREADY_SENT"));
      return view;
    },
    [orderRef, side, t],
  );
}
