"use client";

import type { MyListing } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { deleteListing } from "@/lib/my-books";

/**
 * Under a refused reference's copy in « Mes livres » (decided by the human on 05/12/2026, D1): how
 * to go on (another edition in its edit view, or delete it and propose the book again through
 * « Ajouter un livre »), and « Supprimer », confirmed. Readers never saw such a copy, so the API
 * lets it go even when it was published once.
 */
export function RefusedRowActions({ listing }: { listing: MyListing }) {
  const t = useTranslations("myBooks");
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = listing.book.title;

  async function remove() {
    setBusy(true);
    try {
      const outcome = await deleteListing(listing.id);
      if (outcome.ok) toast.success(t("editor.toasts.removedRefused", { title }));
      else if (!outcome.signedOut) toast.error(t(`editor.formErrors.${outcome.form ?? "failed"}`));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span data-slot="refused-next" className="mt-1 block text-[12.5px] text-ink-2">
      {t("refusedNext")}
      {listing.deletable ? (
        <>
          {" "}
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            aria-label={t("removeNamed", { title })}
            onClick={() => setConfirm(true)}
            className={cn("inline-flex min-h-11 cursor-pointer items-center rounded-sm font-medium text-danger underline-offset-4 hover:underline", focusRing)}
          >
            {t("editor.removeRefused")}
          </button>
          <AlertOverlay
            open={confirm}
            onOpenChange={setConfirm}
            title={t("editor.removeConfirm.titleRefused")}
            description={t("editor.removeConfirm.description", { title })}
            cancelLabel={t("editor.removeConfirm.cancel")}
            confirmLabel={t("editor.removeConfirm.confirm")}
            destructive
            onConfirm={() => {
              setConfirm(false);
              void remove();
            }}
          />
        </>
      ) : null}
    </span>
  );
}
