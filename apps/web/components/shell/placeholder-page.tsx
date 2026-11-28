import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";

/** The MVP routes not built yet, each naming what it will hold (`pages.<page>` in fr.json). */
export const PLACEHOLDER_PAGES = [
  "home",
  "search",
  "stores",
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
  "forgotPassword",
] as const;
export type PlaceholderPageName = (typeof PLACEHOLDER_PAGES)[number];

export function PlaceholderPage({ page }: { page: PlaceholderPageName }) {
  const t = useTranslations("pages");
  const states = useTranslations("states");
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      // check-messages-ignore: every page of PLACEHOLDER_PAGES is rendered against fr.json in states.test.tsx
      label={t(`${page}.label`)}
      // check-messages-ignore: same proof as above
      title={t(`${page}.title`)}
      // check-messages-ignore: same proof as above
      description={t(`${page}.description`)}
      actions={page === "home" ? undefined : [{ href: routes.home, label: states("backHome"), variant: "ink" }]}
    />
  );
}
