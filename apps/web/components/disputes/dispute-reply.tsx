"use client";

import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { DISPUTE_RULES } from "@binah/shared";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState } from "react";
import { toast } from "sonner";
import { useRefreshWithLoading, useTrackLoading } from "@/lib/loading";
import { type DisputeOutcome, type DisputeView, disputeTextFits } from "@/lib/disputes";
import { DisputePhotos, type DisputePhotosState } from "./dispute-photos";

/**
 * On a phone the tab bar (82 px) and the pill over it (to 144 px) float over the page: « Envoyer »,
 * scrolled to or focused, stops above them, never under (review 09-04 P3, browser check at 390 px).
 */
export const sendRoom = "max-desktop:scroll-mb-[calc(160px+env(safe-area-inset-bottom))]";

/** The sentence of a refused write: the 14-02 guard's reason, an API code of `errors`, or the action's own failure. */
export function useDisputeRefusal() {
  const t = useTranslations("disputes");
  const tRoot = useTranslations();
  const refresh = useRefreshWithLoading();
  return useCallback(
    (outcome: Exclude<DisputeOutcome, { ok: true }>): string | null => {
      if (outcome.signedOut) {
        refresh();
        return null;
      }
      if (outcome.contact) return t(`contact.${outcome.contact.slice("contact:".length)}`);
      if (outcome.code && tRoot.has(`errors.${outcome.code}`)) {
        // Settled or moved on elsewhere meanwhile: the page shows where it stands now.
        if (outcome.code === "DISPUTE_CLOSED" || outcome.code === "DISPUTE_ALREADY_ESCALATED" || outcome.code === "DISPUTE_ALREADY_OPEN") refresh();
        return tRoot(`errors.${outcome.code}`);
      }
      return t("failed");
    },
    [t, tRoot, refresh],
  );
}

/** « Le texte » of a dispute: 10 to 1 000 characters, said under the field with a counter. */
export function DisputeText({ id, label, value, onChange, error, placeholder }: { id: string; label: string; value: string; onChange: (value: string) => void; error?: string | null; placeholder?: string }) {
  const t = useTranslations("disputes");
  return (
    <div>
      <Label htmlFor={id} className="mb-2 text-[13px] text-ink-2">
        {label}
      </Label>
      <Textarea
        id={id}
        rows={4}
        value={value}
        placeholder={placeholder}
        maxLength={DISPUTE_RULES.textMax + 50}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-hint`} className={error ? "mt-1.5 text-[13px] text-accent-strong" : "mt-1.5 text-[12.5px] text-muted"} role={error ? "alert" : undefined}>
        {error ?? t("textHint", { min: DISPUTE_RULES.textMin, max: DISPUTE_RULES.textMax })}
      </p>
    </div>
  );
}

/**
 * « Répondre » (either party, story 09-04): a message with up to 3 photos. The shop's first one
 * answers the dispute. Remounted (a new `key`) after a send, which empties it.
 */
export function DisputeReply({ photoBase, send, onSent }: { photoBase: string; send: (body: { text: string; photoIds: string[] }) => Promise<DisputeOutcome>; onSent: (view: DisputeView) => void }) {
  const t = useTranslations("disputes.reply");
  const refusal = useDisputeRefusal();
  const trackLoading = useTrackLoading();
  const id = useId();
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<DisputePhotosState>({ ids: [], busy: false });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!disputeTextFits(text)) return setError(t("textInvalid", { min: DISPUTE_RULES.textMin, max: DISPUTE_RULES.textMax }));
    setBusy(true);
    const outcome = await trackLoading(send({ text, photoIds: photos.ids }));
    setBusy(false);
    if (outcome.ok) {
      setText("");
      setError(null);
      setRound((was) => was + 1);
      toast.success(t("sent"));
      return onSent(outcome.view);
    }
    const sentence = refusal(outcome);
    if (outcome.contact) setError(sentence);
    else if (sentence) toast.error(sentence);
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
      <DisputeText id={`${id}-reply`} label={t("label")} value={text} onChange={(value) => {
          setText(value);
          setError(null);
        }} error={error} />
      <DisputePhotos key={round} base={photoBase} label={t("photos")} hint={t("photosHint")} onChange={setPhotos} />
      <div className={sendRoom}>
        <Button type="submit" variant="ink" className="h-11.5 rounded-full px-6" disabled={busy || photos.busy} aria-busy={busy || undefined}>
          {busy ? t("busy") : t("send")}
        </Button>
      </div>
    </form>
  );
}
