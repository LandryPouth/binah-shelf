import { cn } from "@binah/ui/lib/utils";
import { pageFrame } from "@/components/shell/reader-shell";
import { OfflineNotice } from "@/components/shell/offline-notice";
import { SellerTabBar, SellerTopNav } from "@/components/shell/seller-navigation";

/** Every /seller/* route: the seller navigation replaces the reader's. */
export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SellerTopNav />
      <main id="contenu" className={cn(pageFrame, "pb-[calc(110px+env(safe-area-inset-bottom))] desktop:pb-24")}>
        {children}
      </main>
      <OfflineNotice />
      <SellerTabBar />
    </>
  );
}
