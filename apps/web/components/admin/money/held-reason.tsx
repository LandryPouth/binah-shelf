"use client";

import { useTranslations } from "next-intl";

/** The reasons 08-14 and 08-06 write, each with its sentence in `heldReasons.why`; and a refusal whose shop cannot be paid now. */
const REASONS = ["ORIGIN_REFUSED", "ABOVE_DAILY_LIMIT", "IDENTIFICATION", "INVALID_REQUEST", "TRIES_EXHAUSTED", "NOT_SENT", "UNKNOWN", "BAD_NUMBER", "REFUSED", "REFUSED_NOT_PAYABLE", "CANCELLED"] as const;

/** Those whose sentence says to send again: `_NO_RESUME` says the same without it. */
const SAYS_RESUME = new Set<string>(["TRIES_EXHAUSTED", "NOT_SENT"] satisfies (typeof REASONS)[number][]);

/**
 * Why a transfer waits or failed, in plain words, for the desk's payouts (story 08-19) and refunds
 * (08-20). `number` is masked; `resumable` is whether « Relancer » is offered under it; a reason this
 * page does not know is said as such, with its code.
 */
export function HeldReason({ reason, number, resumable }: { reason: string; number: string; resumable: boolean }) {
  const t = useTranslations("heldReasons");
  const known = REASONS.find((code) => code === reason);
  if (!known) return <>{t("other", { code: reason })}</>;
  const key = !resumable && SAYS_RESUME.has(known) ? (`${known as "TRIES_EXHAUSTED" | "NOT_SENT"}_NO_RESUME` as const) : known;
  return <>{t(`why.${key}`, { number })}</>;
}
