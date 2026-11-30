import { BackToTop } from "@binah/ui/components/back-to-top";
import { SiteFooter } from "@binah/ui/components/site-footer";
import { SkipLink } from "@binah/ui/components/skip-link";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";
import { ConfirmEmailNotice } from "./confirm-email-notice";
import { OfflineNotice } from "./offline-notice";
import { ReaderTabBar, ReaderTopNav, type ShellUser } from "./reader-navigation";

/**
 * The reader's frame: top bar, page, footer, and the thumb tab bar on mobile. A
 * signed-in reader whose address is not confirmed sees the quiet reminder above the page.
 */
export function ReaderShell({
  children,
  user = null,
  emailUnconfirmed = false,
}: {
  children: React.ReactNode;
  user?: ShellUser | null;
  emailUnconfirmed?: boolean;
}) {
  const t = useTranslations("footer");
  const app = useTranslations("app");
  const shell = useTranslations("shell");
  return (
    <>
      <SkipLink label={shell("skip")} />
      <ReaderTopNav user={user} />
      <main id="contenu" className={pageFrame}>
        {user && emailUnconfirmed ? <ConfirmEmailNotice /> : null}
        {children}
      </main>
      <SiteFooter
          linkAs={Link}
          name={app("name")}
          slogan={t("slogan")}
          subline={t("subline")}
          navLabel={t("label")}
          colophon={t("colophon", { year: currentYear() })}
          toTopLabel={t("toTop")}
          columns={[
            {
              title: t("read.title"),
              links: [
                { href: routes.search, label: t("read.catalogue") },
                { href: routes.stores, label: t("read.stores") },
                { href: routes.account, label: t("read.orders") },
              ],
            },
            { title: t("sell.title"), links: [{ href: routes.seller, label: t("sell.openStore") }] },
            {
              title: t("about.title"),
              links: [
                { href: routes.help, label: t("about.help") },
                { href: routes.help, label: t("about.disputes") },
              ],
            },
          ]}
        />
      <BackToTop label={shell("backToTop")} />
      <OfflineNotice />
      <ReaderTabBar user={user} />
    </>
  );
}

/** The year of the footer's colophon, read when the page is rendered. */
const currentYear = () => new Date().getFullYear();

/** Width and gutters of a page, shared by every shell. */
export const pageFrame = "mx-auto w-full max-w-[1320px] px-[18px] pt-6 pb-16 desktop:px-10 desktop:pt-12 desktop:pb-24";
