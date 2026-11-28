import { BackToTop } from "@binah/ui/components/back-to-top";
import { SkipLink } from "@binah/ui/components/skip-link";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { ClientMessages } from "@/components/shell/client-messages";
import { pageFrame } from "@/components/shell/reader-shell";
import { OfflineNotice } from "@/components/shell/offline-notice";
import { SellerTabBar, SellerTopNav } from "@/components/shell/seller-navigation";

/** Every /seller/* route: the seller navigation replaces the reader's. */
export default function SellerLayout({ children }: { children: React.ReactNode }) {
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
