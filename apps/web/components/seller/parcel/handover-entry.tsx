"use client";

import type { SellerParcel } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { CodeBoxes } from "@/components/onboarding/code-boxes";
import { useFormat } from "@/lib/format";
import { handOver, type HandoverOutcome } from "@/lib/seller-parcel";

const LENGTH = 4;

type Refusal = { kind: "wrong"; triesLeft: number } | { kind: "locked"; until: string } | { kind: "blocked" } | null;

/**
 * « Remettre le colis » (story 09-01, board Vendeur-remise-mobile): the shop never sees the code;
 * it asks the reader, who reads it on their phone once the books are checked, and types the 4
 * digits. The last digit sends them. A wrong code says the tries left; five wrong codes in 15 min
 * lock the boxes until the time said (Douala). The API decides: this only says its answer.
 * Story 09-03: the third lock of one code blocks it (« Le client doit demander un nouveau code. »)
 * until the reader asks a new one on their order page; « Le client a un nouveau code » opens the
 * boxes again, and the API says whether the block is gone. A wrong code may be the old one: the
 * reader may have asked a new code meanwhile, said under the tries left.
 */
export function HandoverEntry({ parcel, onOutcome }: { parcel: SellerParcel; onOutcome: (outcome: HandoverOutcome) => void }) {
  const t = useTranslations("sellerParcel.handover");
  const format = useFormat();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal>(parcel.handoverBlocked ? { kind: "blocked" } : null);
  const locked = refusal?.kind === "locked" || refusal?.kind === "blocked";
  const boxes = useRef<HTMLInputElement>(null);
  // Disabled while the code is checked, the boxes lose the focus: a wrong code gives it back, so
  // the next digit typed starts the new code (browser check of story 09-01).
  useEffect(() => {
    if (!busy && refusal?.kind === "wrong") boxes.current?.focus();
  }, [busy, refusal]);
  // The lock ends at `until`: the boxes open again then, emptied, without reloading the page (review round 2).
  const lockedUntil = refusal?.kind === "locked" ? refusal.until : null;
  useEffect(() => {
    if (!lockedUntil) return;
    const unlock = () => {
      setCode("");
      setRefusal(null);
    };
    const wait = new Date(lockedUntil).getTime() - Date.now();
    if (!(wait > 0)) {
      unlock();
      return;
    }
    const timer = setTimeout(unlock, Math.min(wait, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [lockedUntil]);
  // Unlocked again: the focus goes back to the boxes.
  useEffect(() => {
    if (open && !busy && refusal === null) boxes.current?.focus();
  }, [open, busy, refusal]);
  // « Remettre le colis » opens the boxes ready to type.
  useEffect(() => {
    if (open) boxes.current?.focus();
  }, [open]);

  async function send(digits: string) {
    if (busy || locked || digits.length !== LENGTH) return;
    setBusy(true);
    const outcome = await handOver(parcel.ref, digits);
    setBusy(false);
    if (!outcome.ok && "triesLeft" in outcome) setRefusal({ kind: "wrong", triesLeft: outcome.triesLeft });
    else if (!outcome.ok && "lockedUntil" in outcome) setRefusal({ kind: "locked", until: outcome.lockedUntil });
    else if (!outcome.ok && "blocked" in outcome) setRefusal({ kind: "blocked" });
    else setRefusal(null);
    onOutcome(outcome);
  }

  function change(digits: string) {
    setCode(digits);
    // A new code typed after a wrong one: the red goes with the first digit.
    if (refusal?.kind === "wrong" && digits.length < LENGTH) setRefusal(null);
  }

  // The reader says they have a new code: the boxes open again, emptied; the API says whether it is.
  function retry() {
    setCode("");
    setRefusal(null);
  }

  if (!open)
    return (
      <Button type="button" variant="ink" size="lg" className="mt-4 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8" onClick={() => setOpen(true)}>
        {t("open")}
      </Button>
    );

  const said =
    refusal?.kind === "wrong"
      ? t("wrong", { count: refusal.triesLeft })
      : refusal?.kind === "locked"
        ? t("locked", { time: format.clockAt(refusal.until) })
        : refusal?.kind === "blocked"
          ? t("blocked")
          : null;

  return (
    <section aria-labelledby={`${id}-title`} className="mt-6 border-t-2 border-ink pt-5">
      <h3 id={`${id}-title`} className="font-serif text-[26px] leading-[1.1] font-normal text-ink">
        {t("title", { name: parcel.buyer.name })}
      </h3>
      <p id={`${id}-hint`} className="mt-2 text-[14.5px] text-ink-2">
        {t("hint")}
      </p>
      <div className="mt-5">
        <CodeBoxes
          ref={boxes}
          id={`${id}-code`}
          label={t("label")}
          length={LENGTH}
          value={code}
          onChange={change}
          onComplete={send}
          invalid={refusal !== null}
          disabled={busy || locked}
          describedBy={said ? `${id}-said` : `${id}-hint`}
        />
      </div>
      {said ? (
        <p id={`${id}-said`} role="alert" className="mt-3 text-[14.5px] font-medium text-danger">
          {said}
        </p>
      ) : null}
      {refusal?.kind === "wrong" ? <p className="mt-1 text-[13.5px] text-ink-2">{t("wrongRenewed")}</p> : null}
      {refusal?.kind === "blocked" ? (
        <>
          <p className="mt-1 text-[13.5px] text-ink-2">{t("blockedHint")}</p>
          <Button type="button" variant="outline" size="lg" className="mt-4 h-11 rounded-full px-5 text-[14px]" onClick={retry}>
            {t("newCode")}
          </Button>
        </>
      ) : null}
      <Button
        type="button"
        variant="ink"
        size="lg"
        className="mt-5 h-12 w-full rounded-full text-[15px] desktop:w-auto desktop:px-8"
        disabled={busy || locked || code.length !== LENGTH || refusal !== null}
        aria-busy={busy || undefined}
        onClick={() => send(code)}
      >
        {busy ? t("busy") : t("submit")}
      </Button>
    </section>
  );
}
