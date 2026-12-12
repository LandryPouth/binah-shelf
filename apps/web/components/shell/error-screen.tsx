"use client";

import { ErrorState } from "@binah/ui/components/states";
import * as Sentry from "@sentry/nextjs";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

export type ErrorScreenProps = { error: Error & { digest?: string }; reset: () => void };

/**
 * The `error.tsx` of every shell: the server-error state of the `Etats` board, with a retry. The
 * error is reported (scrubbed, without its message; nothing is sent without Sentry started).
 */
export function ErrorScreen({ error, reset }: ErrorScreenProps) {
  const t = useTranslations("states.error");
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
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
