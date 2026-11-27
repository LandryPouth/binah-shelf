"use client";

import { OfflineState } from "@binah/ui/components/states";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** The offline pill of the `Etats` board, above the tab bar while the network is gone. */
export function OfflineNotice() {
  const t = useTranslations("states.offline");
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div className="fixed inset-x-3.5 bottom-[calc(92px+env(safe-area-inset-bottom))] z-50 flex justify-center desktop:bottom-6">
      <OfflineState message={t("message")} retry={{ label: t("retry"), onClick: () => router.refresh() }} />
    </div>
  );
}
