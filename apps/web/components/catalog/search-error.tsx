"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

/** The search could not reach the API: the server-error state, whose retry runs the search again. */
export function SearchError() {
  const t = useTranslations("states.error");
  const router = useRouter();
  return (
    <ErrorState
      level={1}
      label={t("label")}
      title={t("title")}
      description={t("description")}
      retry={{ label: t("retry"), onClick: () => router.refresh() }}
    />
  );
}
