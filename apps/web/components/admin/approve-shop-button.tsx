"use client";

import { Button } from "@binah/ui/components/button";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { approveShop } from "@/lib/shops-client";

/**
 * « Valider » on a pending shop (story 03-01): the API approves it, promotes its owner and
 * journals it; the list is read again from the API. Story 03-04 adds refusal and change
 * requests, each with its reason.
 */
export function ApproveShopButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("adminDesk.applications");
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function approve() {
    if (pending) return;
    setPending(true);
    const outcome = await approveShop(id);
    setPending(false);
    if (outcome.ok) toast.success(t("approved", { name }));
    else if (outcome.error === "notPending") toast.info(t("errors.notPending"));
    else if (outcome.error === "failed") toast.error(t("errors.failed"));
    router.refresh();
  }

  return (
    <Button type="button" variant="ink" className="h-11 px-5 text-[14.5px]" disabled={pending} aria-busy={pending || undefined} onClick={approve}>
      {t("approve")}
    </Button>
  );
}
