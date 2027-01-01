"use client";

import { useTranslations } from "next-intl";

/** The reasons 08-14 and 08-06 write, each with its sentence in `heldReasons.why`; and a refusal whose shop cannot be paid now. */
const REASONS = ["ORIGIN_REFUSED", "ABOVE_DAILY_LIMIT", "IDENTIFICATION", "INVALID_REQUEST", "TRIES_EXHAUSTED", "NOT_SENT", "UNKNOWN", "BAD_NUMBER", "REFUSED", "REFUSED_NOT_PAYABLE", "CANCELLED"] as const;

/**
 * Why a transfer waits or failed, in plain words, for the desk's payouts (story 08-19) and refunds
 * (08-20). `number` is masked; a reason this page does not know is said as such, with its code.
 */
export function HeldReason({ reason, number }: { reason: string; number: string }) {
  const t = useTranslations("heldReasons");
  const known = REASONS.find((code) => code === reason);
  return <>{known ? t(`why.${known}`, { number }) : t("other", { code: reason })}</>;
}
