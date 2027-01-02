import { getTranslations } from "next-intl/server";
import { ReliabilityLoading } from "@/components/reputation/reliability-view";

export default async function Loading() {
  const t = await getTranslations("reliability");
  return <ReliabilityLoading label={t("loading")} />;
}
