"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { doualaDayOrNull, useFormat } from "@/lib/format";
import type { PublicRating } from "@/lib/ratings";
import { Stars, useFocusWhen } from "./rating-parts";

/** Older than this, a comment carries its date rather than « il y a N jours ». */
const RELATIVE_DAYS = 30;

/** « il y a 3 jours » from the day of publication (board Vendeur-vitrine), weeks after seven days, then the date. */
function useAge(now: string) {
  const t = useTranslations("ratings.store");
  const relative = useFormatter();
  const format = useFormat();
  return (day: string): string => {
    const today = doualaDayOrNull(now);
    const published = new Date(`${day}T12:00:00Z`);
    const current = new Date(`${today}T12:00:00Z`);
    const days = Math.round((current.getTime() - published.getTime()) / 86_400_000);
    if (today === null || !(days < RELATIVE_DAYS)) return format.calendarDay(day, { year: true });
    if (days <= 0) return t("today");
    // « hier », « il y a 3 jours », then « la semaine dernière », as the board words it.
    return relative.relativeTime(published, { now: current, unit: days < 7 ? "day" : "week" });
  };
}

/**
 * One published comment, as the shop's public page and the shop's own list show it: the stars
 * (from 3 readers), who and when, the words, the refund, the shop's answer, then the reader's
 * action (`children`). `answerLabel`: « Réponse de <shop> », « Votre réponse » on the shop's page.
 * `focusReply`: the answer has just been posted.
 */
export function RatingRow({ rating, now, answerLabel, focusReply, children }: { rating: PublicRating; now: string; answerLabel: string; focusReply?: boolean; children?: ReactNode }) {
  const t = useTranslations("ratings.store");
  const tRatings = useTranslations("ratings");
  const age = useAge(now);
  const reply = useFocusWhen<HTMLDivElement>(focusReply);
  // No name and not deleted: the account's name cannot be published.
  const who = rating.authorDeleted ? t("deleted") : (rating.author ?? tRatings("anonymous"));
  return (
    <li data-slot="rating" className="border-b border-line py-5">
      {rating.stars !== null ? <Stars value={rating.stars} /> : null}
      <p className="mt-1.5 text-[13px] text-muted">{`${who} · ${age(rating.at)}`}</p>
      <p className="mt-2 text-[15.5px] break-words whitespace-pre-line text-ink">{rating.comment}</p>
      {rating.refundGranted ? <p className="mt-2 text-[13px] font-medium text-ink-2">{t("refund")}</p> : null}
      {rating.reply ? (
        <div ref={reply} tabIndex={-1} className="mt-3 border-l-2 border-ink pl-3.5 outline-none">
          <p className="text-[12.5px] text-muted">{answerLabel}</p>
          <p className="mt-1 text-[14.5px] break-words whitespace-pre-line text-ink-2">{rating.reply}</p>
        </div>
      ) : null}
      {children}
    </li>
  );
}
