"use client";

import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { routes } from "@/lib/navigation";
import { reopenApplication } from "@/lib/shops-client";

/**
 * A refused application (stories 03-03, 03-04): the team's reason, « Modifier ma demande »
 * (REFUSED → DRAFT, the history kept, then the steps again) and « Nous contacter » beside it.
 * A lost session or a status moved meanwhile refreshes the page, which shows where it stands.
 */
export function RefusedState({ reason }: { reason: string | null }) {
  const t = useTranslations("onboarding");
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function reopen() {
    if (pending) return;
    setPending(true);
    const outcome = await reopenApplication();
    setPending(false);
    if (outcome.ok) {
      router.push(routes.sellOnboarding);
      router.refresh();
      return;
    }
    if (outcome.signedOut || outcome.form === "locked") router.refresh();
    else toast.error(t("refused.failed"));
  }

  return (
    <EmptyState
      level={1}
      linkAs={Link}
      label={t("refused.label")}
      title={t("refused.title")}
      description={reason ?? undefined}
      actions={[
        { onClick: reopen, label: t("refused.reopen"), variant: "ink" },
        { href: routes.help, label: t("refused.action"), variant: "line" },
      ]}
    />
  );
}
