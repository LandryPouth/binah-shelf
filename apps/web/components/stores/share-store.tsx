"use client";

import { Button } from "@binah/ui/components/button";
import { Share } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

/**
 * « Partager » (board Boutique): the phone's share sheet when the browser has one, else the
 * page's address copied, said by a toast. A share the visitor cancels is no error.
 */
export function ShareStore({ name }: { name: string }) {
  const t = useTranslations("stores.page");
  async function share() {
    const url = window.location.href.split("#")[0]!;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, url });
      } catch {
        // Cancelled, or refused by the browser: nothing to say.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("shared"));
    } catch {
      toast.error(t("shareFailed"));
    }
  }
  return (
    <Button type="button" variant="outline" aria-label={t("shareLabel")} onClick={() => void share()} className="h-11 gap-2 rounded-full px-[18px] text-[14px]">
      <Share aria-hidden="true" size={18} strokeWidth={1.7} />
      {t("share")}
    </Button>
  );
}
