"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

/**
 * The search could not reach the API: the server-error state, whose retry runs the search again.
 * `level`: its title's heading level (2 under the idle page's « Chercher », story 16-03).
 */
export function SearchError({ level = 1 }: { level?: 1 | 2 }) {
  const t = useTranslations("states.error");
  const router = useRouter();
  return (
    <ErrorState
      level={level}
      label={t("label")}
      title={t("title")}
      description={t("description")}
      retry={{ label: t("retry"), onClick: () => router.refresh() }}
    />
  );
}
