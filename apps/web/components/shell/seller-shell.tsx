import { BackToTop } from "@binah/ui/components/back-to-top";
import { SkipLink } from "@binah/ui/components/skip-link";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { ClientMessages } from "./client-messages";
import { OfflineNotice } from "./offline-notice";
import { pageFrame } from "./reader-shell";
import { SellerTabBar, SellerTopNav } from "./seller-navigation";

/** The seller's frame: the seller navigation replaces the reader's. */
export function SellerShell({ children }: { children: React.ReactNode }) {
  const shell = useTranslations("shell");
  return (
    <ClientMessages segment="seller">
      <SkipLink label={shell("skip")} />
      <SellerTopNav />
      <main id="contenu" className={cn(pageFrame, "pb-[calc(110px+env(safe-area-inset-bottom))] desktop:pb-24")}>
        {children}
      </main>
      <BackToTop label={shell("backToTop")} />
      <OfflineNotice />
      <SellerTabBar />
    </ClientMessages>
  );
}
