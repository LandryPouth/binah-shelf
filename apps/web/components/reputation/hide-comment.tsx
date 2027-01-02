"use client";

import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Textarea } from "@binah/ui/components/textarea";
import { RATING_RULES, tidyRatingText } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useRefreshWithLoading, useTrackLoading } from "@/lib/loading";
import { routes } from "@/lib/navigation";
import { hideRating } from "@/lib/ratings";

/**
 * « Masquer » (story 18-04), drawn for an admin only: the comment and the answer disappear, the
 * stars stay, and the reason goes to the journal. The API decides (guichet's gate, story 10-07).
 */
export function HideComment({ ratingId, onHidden }: { ratingId: string; onHidden: () => void }) {
  const t = useTranslations("ratings.hide");
  const tRatings = useTranslations("ratings");
  const tRoot = useTranslations();
  const close = useTranslations("shell")("close");
  const refresh = useRefreshWithLoading();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const length = Array.from(tidyRatingText(reason)).length;
  const fits = length >= RATING_RULES.hideReasonMin && length <= RATING_RULES.hideReasonMax;

  async function hide() {
    if (busy || !fits) return;
    setError(null);
    setBusy(true);
    const outcome = await trackLoading(hideRating(ratingId, tidyRatingText(reason)));
    setBusy(false);
    if (outcome.ok) {
      setOpen(false);
      return onHidden();
    }
    if (outcome.secondFactor) return setError("secondFactor");
    if (outcome.signedOut) return refresh();
    setError(outcome.code && tRoot.has(`errors.${outcome.code}`) ? tRoot(`errors.${outcome.code}`) : tRatings("failed"));
  }

  return (
    <>
      <Button variant="link" type="button" className="mt-2 h-11 px-0 text-[13px] text-muted" onClick={() => setOpen(true)}>
        {t("button")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("effect")}
        closeLabel={close}
        footer={
          <Button type="button" variant="ink" className="h-12 px-6" disabled={busy || !fits} onClick={hide}>
            {t("button")}
          </Button>
        }
      >
        <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
          {t("reason")}
        </Label>
        <Textarea id={id} rows={3} value={reason} maxLength={RATING_RULES.hideReasonMax + 50} onChange={(event) => setReason(event.target.value)} />
        {error ? (
          <p role="alert" className="mt-2 text-[14px] text-accent-strong">
            {error === "secondFactor" ? (
              <>
                {t("secondFactor")}{" "}
                <Link href={routes.admin} className="font-medium text-ink underline underline-offset-3">
                  {t("desk")}
                </Link>
              </>
            ) : (
              error
            )}
          </p>
        ) : null}
      </Overlay>
    </>
  );
}
