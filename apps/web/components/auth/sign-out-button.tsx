"use client";

import { Button } from "@binah/ui/components/button";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { signOut } from "@/lib/session-client";

/** Ends this device's session, then back to the home page, signed out. */
export function SignOutButton() {
  const router = useRouter();
  const t = useTranslations("auth.session");
  const [pending, setPending] = useState(false);

  async function onClick() {
    setPending(true);
    if (await signOut()) {
      toast.info(t("signedOut"));
      router.replace("/");
      router.refresh();
      return;
    }
    setPending(false);
    toast.error(t("signOutFailed"));
  }

  return (
    <Button type="button" variant="outline" onClick={onClick} disabled={pending}>
      {t("signOut")}
    </Button>
  );
}
