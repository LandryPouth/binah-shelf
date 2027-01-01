import { cn } from "@binah/ui/lib/utils";
import { ConfirmEmailNotice } from "./confirm-email-notice";
import { OfflineNotice } from "./offline-notice";

/**
 * The quiet pills over a page (board Etats): offline, and « Confirmez votre adresse
 * email » for a signed-in reader whose address is not confirmed. They float at `--notice-lift`
 * from the screen's foot: above the tab bar on mobile (`tabBar`), above whatever stands over it
 * when the page has a bar (`data-bottom-bar`: `GlassBar`, the search's dock, « Haut de page »),
 * and above « Haut de page » on desktop.
 *
 * `sticky`, last in the shell, not `fixed`: at the page's end the pills take their own room, so
 * the last lines always scroll clear of them, whatever the pill's height. The page's end
 * already keeps 64 px free, taken back by `-mt-16`. With no pill, `empty:hidden` leaves nothing.
 */
export function ShellNotices({ emailUnconfirmed = false, tabBar = true }: { emailUnconfirmed?: boolean; tabBar?: boolean }) {
  return (
    <div
      data-slot="shell-notices"
      className={cn(
        "pointer-events-none sticky z-50 mx-3.5 -mt-16 flex flex-col items-center gap-2 empty:hidden [&>*]:pointer-events-auto",
        "bottom-[calc(var(--notice-lift)+env(safe-area-inset-bottom))] mb-[calc(var(--notice-lift)+env(safe-area-inset-bottom))]",
        tabBar ? "[--notice-lift:calc(var(--tab-bar-height)+12px)]" : "[--notice-lift:16px]",
        "max-desktop:[html:has([data-bottom-bar])_&]:[--notice-lift:180px]",
        "desktop:[--notice-lift:24px] desktop:[html[data-away]:has([data-slot=back-to-top])_&]:[--notice-lift:84px]",
      )}
    >
      {emailUnconfirmed ? <ConfirmEmailNotice /> : null}
      <OfflineNotice />
    </div>
  );
}
