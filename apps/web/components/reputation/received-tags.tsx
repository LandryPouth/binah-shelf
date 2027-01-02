"use client";

import { useTranslations } from "next-intl";
import type { RatingTagCount } from "@/lib/ratings";
import { TagCounts } from "./rating-parts";

/** « Ce que disent les boutiques » (story 18-04), the reader's own: the tags from 3 shops, mixed; null under 3. */
export function ReceivedTags({ tags }: { tags: RatingTagCount[] | null }) {
  const t = useTranslations("ratings.account");
  if (!tags || tags.length === 0) return <p className="max-w-[440px] pt-5 text-ink-2">{t("none")}</p>;
  return <TagCounts tags={tags} className="max-w-[440px] pt-3" />;
}
