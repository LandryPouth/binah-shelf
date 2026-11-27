import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";

/** The MVP routes not built yet, each naming what it will hold (`pages.<page>` in fr.json). */
export const PLACEHOLDER_PAGES = [
  "home",
  "search",
  "stores",
  "store",
  "shelf",
  "cart",
  "account",
  "help",
  "sellerStorefront",
  "sellerStock",
  "sellerOrders",
  "sellerMoney",
  "sellerSettings",
  "admin",
] as const;
export type PlaceholderPageName = (typeof PLACEHOLDER_PAGES)[number];

export function PlaceholderPage({ page }: { page: PlaceholderPageName }) {
  const t = useTranslations("pages");
  const states = useTranslations("states");
  return (
    <EmptyState
      linkAs={Link}
      label={t(`${page}.label`)}
      title={t(`${page}.title`)}
      description={t(`${page}.description`)}
      actions={page === "home" ? undefined : [{ href: routes.home, label: states("backHome"), variant: "ink" }]}
    />
  );
}
