"use client";

import type { CoverCredit as CoverCreditData } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { removeCover } from "@/lib/edition-covers";

/**
 * Under an edition cover the book page shows (story 15-01): the discreet « Couverture : Open
 * Library », linking to the edition on openlibrary.org; seen by an admin, « Retirer cette
 * couverture » behind a confirmation (a publisher's takedown request, rare). The cover is then
 * never looked up again and the page shows the copies' photos.
 */
export function CoverCredit({ credit, admin }: { credit: CoverCreditData; admin: boolean }) {
  const t = useTranslations("book.cover");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    const answer = await removeCover(credit.editionId);
    setBusy(false);
    if (answer.ok) {
      toast.success(t("removed"));
      return router.refresh();
    }
    if (answer.error === "signedOut") return router.refresh();
    toast.error(answer.error === "secondFactor" ? t("secondFactor") : t("removeFailed"));
  }

  return (
    <div data-slot="cover-credit" className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] text-muted desktop:justify-start">
      <a href={credit.openLibraryUrl} target="_blank" rel="noopener noreferrer" className={cn("inline-flex min-h-6 items-center rounded-sm py-1 underline-offset-2 hover:underline", focusRing)}>
        {t("credit")}
      </a>
      {admin ? (
        <>
          <Button type="button" variant="link" className="h-auto min-h-6 px-0 py-1 text-[12.5px] text-destructive" disabled={busy} onClick={() => setConfirming(true)}>
            {t("remove")}
          </Button>
          <AlertOverlay
            open={confirming}
            onOpenChange={setConfirming}
            title={t("removeTitle")}
            description={t("removeDescription")}
            cancelLabel={t("removeCancel")}
            confirmLabel={t("removeConfirm")}
            destructive
            onConfirm={() => void remove()}
          />
        </>
      ) : null}
    </div>
  );
}
