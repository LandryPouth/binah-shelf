import { BackToTop } from "@binah/ui/components/back-to-top";
import { BarsState } from "@binah/ui/hooks/use-bars";
import { SkipLink } from "@binah/ui/components/skip-link";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { ClientMessages } from "./client-messages";
import { pageFrame, screenColumn } from "./reader-shell";
import { SellerTabBar, SellerTopNav } from "./seller-navigation";
import { ShellNotices } from "./shell-notices";

/**
 * The seller's frame: the seller navigation replaces the reader's; the same quiet pills.
 * `parcels`: the « Colis » count (story 07-06), `requests` the « Demandes » one (story 11-05), read by the layout from the API.
 */
export function SellerShell({
  children,
  emailUnconfirmed = false,
  parcels = 0,
  requests = 0,
}: {
  children: React.ReactNode;
  emailUnconfirmed?: boolean;
  parcels?: number;
  requests?: number;
}) {
  const shell = useTranslations("shell");
  return (
    <ClientMessages segment="seller">
      <SkipLink label={shell("skip")} />
      <div className={screenColumn}>
        <SellerTopNav parcels={parcels} requests={requests} />
        <main id="contenu" className={cn(pageFrame, "pb-[calc(110px+env(safe-area-inset-bottom))] desktop:pb-24")}>
          {children}
        </main>
      </div>
      <BarsState />
      <BackToTop label={shell("backToTop")} />
      <ShellNotices emailUnconfirmed={emailUnconfirmed} />
      <SellerTabBar parcels={parcels} requests={requests} />
    </ClientMessages>
  );
}
