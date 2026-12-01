import { cn } from "@binah/ui/lib/utils";
import { ConfirmEmailNotice } from "./confirm-email-notice";
import { OfflineNotice } from "./offline-notice";

/**
 * The quiet pills over a page (board Etats): offline, and « Confirmez votre adresse
 * email » for a signed-in reader whose address is not confirmed. Stacked above the tab
 * bar on mobile (`tabBar`), at the bottom of the window on desktop.
 */
export function ShellNotices({ emailUnconfirmed = false, tabBar = true }: { emailUnconfirmed?: boolean; tabBar?: boolean }) {
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-3.5 z-50 flex flex-col items-center gap-2 desktop:bottom-6 [&>*]:pointer-events-auto",
        tabBar ? "bottom-[calc(92px+env(safe-area-inset-bottom))]" : "bottom-[calc(16px+env(safe-area-inset-bottom))]",
      )}
    >
      {emailUnconfirmed ? <ConfirmEmailNotice /> : null}
      <OfflineNotice />
    </div>
  );
}
