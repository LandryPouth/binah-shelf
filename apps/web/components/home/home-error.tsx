"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

/**
 * The home's data could not be read: the server-error state in the data's place, whose
 * retry reloads it. A client component: its copy is in the `states` group every page sends.
 */
export function HomeError() {
  const t = useTranslations("states.error");
  const router = useRouter();
  return (
    <ErrorState
      label={t("label")}
      title={t("title")}
      description={t("description")}
      retry={{ label: t("retry"), onClick: () => router.refresh() }}
    />
  );
}
