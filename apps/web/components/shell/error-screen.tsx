"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useTranslations } from "next-intl";

export type ErrorScreenProps = { error: Error & { digest?: string }; reset: () => void };

/** The `error.tsx` of every shell: the server-error state of the `Etats` board, with a retry. */
export function ErrorScreen({ error, reset }: ErrorScreenProps) {
  const t = useTranslations("states.error");
  return (
    <ErrorState
      level={1}
      label={t("label")}
      title={t("title")}
      description={t("description")}
      retry={{ label: t("retry"), onClick: reset }}
      reference={error.digest ? t("reference", { digest: error.digest }) : undefined}
    />
  );
}
