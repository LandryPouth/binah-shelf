import { BackToTop } from "@binah/ui/components/back-to-top";
import { cn } from "@binah/ui/lib/utils";
import { SiteFooter } from "@binah/ui/components/site-footer";
import { SkipLink } from "@binah/ui/components/skip-link";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { routes } from "@/lib/navigation";
import { ShellNotices } from "./shell-notices";
import { ReaderTabBar, ReaderTopNav, type ShellUser } from "./reader-navigation";

/**
 * The reader's frame: top bar, page, footer, and the thumb tab bar on mobile. A
 * signed-in reader whose address is not confirmed sees the quiet reminder pill.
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
      <div className={screenColumn}>
        <ReaderTopNav user={user} />
        <main id="contenu" className={cn(pageFrame, heldRoom)}>
          {children}
        </main>
      </div>
      {/* Held back while a page still has content to load below (`data-footer-held`, e.g. the
          search's next results), and only when scripting is on: without JavaScript nothing
          loads below, so the footer stays. */}
      <div data-slot="footer-hold" className={footerHold}>
        <SiteFooter
          linkAs={Link}
          name={app("name")}
          slogan={t("slogan")}
          subline={t("subline")}
          navLabel={t("label")}
          colophon={t("colophon", { year: currentYear() })}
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
      </div>
      <BackToTop label={shell("backToTop")} />
      <ShellNotices emailUnconfirmed={user !== null && emailUnconfirmed} />
      <ReaderTabBar user={user} />
    </>
  );
}

/** Hides the footer while the page holds it (see above); a reader without JavaScript always keeps it. */
export const footerHold = "contents [@media(scripting:enabled)]:[body:has([data-footer-held])_&]:hidden";

/** The year of the footer's colophon, read when the page is rendered. */
const currentYear = () => new Date().getFullYear();

/**
 * While the footer is held, the page's end is the screen's end: on a phone the last row needs
 * room above the tab bar (82 px) and the pill over it (to 144 px), or they cover it.
 */
export const heldRoom =
  "[body:has([data-footer-held])_&]:pb-[calc(160px+env(safe-area-inset-bottom))] desktop:[body:has([data-footer-held])_&]:pb-24";

/**
 * The bar and the page of every shell: at least one screen tall, even with nothing in the page,
 * so the footer starts at the screen's foot at the earliest, never mid-screen (ui-rules.md,
 * « Hauteur des pages »). `svh`: the screen a phone shows with its URL bar, never taller.
 */
export const screenColumn = "flex min-h-svh flex-col";

/** Width and gutters of a page, shared by every shell; it takes the column's free height. */
export const pageFrame = "mx-auto w-full flex-1 max-w-[1320px] px-[18px] pt-6 pb-16 desktop:px-10 desktop:pt-12 desktop:pb-24";
