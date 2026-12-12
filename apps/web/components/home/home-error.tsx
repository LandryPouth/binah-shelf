"use client";

import { ErrorState } from "@binah/ui/components/states";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

/**
 * The home's data could not be read: the server-error state in the data's place, whose
 * retry reloads it. A client component: its copy is in the `states` group every page sends.
 * `titleId` names its title, for the section it stands in (`aria-labelledby`).
 */
export function HomeError({ titleId }: { titleId: string }) {
  const t = useTranslations("states.error");
  const router = useRouter();
  return (
    <ErrorState
      label={t("label")}
      title={<span id={titleId}>{t("title")}</span>}
      description={t("description")}
      retry={{ label: t("retry"), onClick: () => router.refresh() }}
    />
  );
}
