"use client";

import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { approveShop } from "@/lib/shops-client";

/**
 * « Valider » on a pending shop (story 03-01): confirmed first (AlertOverlay: the shop goes
 * online and its owner becomes a bookseller, with no undo yet), then the API approves it,
 * promotes its owner and journals it; the list is read again from the API. Story 03-04 adds
 * refusal and change requests, each with its reason.
 *
 * Once the shop leaves the list (approved, or already reviewed), focus moves to the next row's
 * « Valider », else to the list heading: the row and its button are gone after the refresh, and
 * focus must not fall to the page (WCAG 2.4.3).
 */
export function ApproveShopButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("adminDesk.applications");
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  async function approve() {
    if (pending) return;
    setConfirming(false);
    setPending(true);
    const outcome = await approveShop(id);
    setPending(false);
    if (outcome.ok) toast.success(t("approved", { name }));
    else if (outcome.error === "notPending") toast.info(t("errors.notPending"));
    else if (outcome.error === "ownerGone") toast.error(t("errors.ownerGone"));
    else if (outcome.error === "failed") toast.error(t("errors.failed"));
    const leaves = outcome.ok || outcome.error === "notPending";
    const next = leaves ? focusAfterLeaving(button.current) : null;
    router.refresh();
    // The target is outside this row, so it outlives the refresh that removes the row.
    next?.focus();
  }

  return (
    <>
      <Button
        ref={button}
        type="button"
        variant="ink"
        data-approve-shop=""
        className="h-11 px-5 text-[14.5px]"
        disabled={pending}
        aria-busy={pending || undefined}
        aria-label={t("approveNamed", { name })}
        onClick={() => setConfirming(true)}
      >
        {t("approve")}
      </Button>
      <AlertOverlay
        open={confirming}
        onOpenChange={setConfirming}
        title={t("confirm.title", { name })}
        description={t("confirm.description")}
        cancelLabel={t("confirm.cancel")}
        confirmLabel={t("approve")}
        onConfirm={approve}
      />
    </>
  );
}

/** The next row's « Valider », else the list heading (`#applications-title`, `tabIndex={-1}`). */
function focusAfterLeaving(button: HTMLButtonElement | null): HTMLElement | null {
  const nextRow = button?.closest("li")?.nextElementSibling;
  const nextButton = nextRow?.querySelector<HTMLButtonElement>("button[data-approve-shop]");
  return nextButton ?? document.getElementById("applications-title");
}
