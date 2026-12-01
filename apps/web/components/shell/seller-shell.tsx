import { BackToTop } from "@binah/ui/components/back-to-top";
import { BarsState } from "@binah/ui/hooks/use-bars";
import { SkipLink } from "@binah/ui/components/skip-link";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { ClientMessages } from "./client-messages";
import { pageFrame, screenColumn } from "./reader-shell";
import { SellerTabBar, SellerTopNav } from "./seller-navigation";
import { ShellNotices } from "./shell-notices";

/** The seller's frame: the seller navigation replaces the reader's; the same quiet pills. */
export function SellerShell({ children, emailUnconfirmed = false }: { children: React.ReactNode; emailUnconfirmed?: boolean }) {
  const shell = useTranslations("shell");
  return (
    <ClientMessages segment="seller">
      <SkipLink label={shell("skip")} />
      <div className={screenColumn}>
        <SellerTopNav />
        <main id="contenu" className={cn(pageFrame, "pb-[calc(110px+env(safe-area-inset-bottom))] desktop:pb-24")}>
          {children}
        </main>
      </div>
      <BarsState />
      <BackToTop label={shell("backToTop")} />
      <ShellNotices emailUnconfirmed={emailUnconfirmed} />
      <SellerTabBar />
    </ClientMessages>
  );
}
