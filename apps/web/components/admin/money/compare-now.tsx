"use client";

import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/navigation";
import { compareNow } from "@/lib/admin-money";

/** « Comparer maintenant » (story 08-09): the page is read again once the comparison is kept. */
export function CompareNow() {
  const t = useTranslations("adminMoney");
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [reading, startReading] = useTransition();
  const [refusal, setRefusal] = useState<"tooSoon" | "failed" | null>(null);

  async function compare() {
    setSending(true);
    setRefusal(null);
    const outcome = await compareNow();
    setSending(false);
    // Signed out or past the second factor: the refresh brings the gate back.
    if (outcome.ok || outcome.error === "signedOut") startReading(() => router.refresh());
    else setRefusal(outcome.error);
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" variant="outline" onClick={compare} disabled={sending || reading}>
        {t("compare.button")}
      </Button>
      <p role="status" className="text-muted">
        {refusal ? t(`compare.${refusal}`) : null}
      </p>
    </div>
  );
}
