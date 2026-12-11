"use client";

import { OfflineState } from "@binah/ui/components/states";
import { useRouter } from "@/i18n/navigation";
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

/** The offline pill of the `Etats` board while the network is gone; `ShellNotices` places it. */
export function OfflineNotice() {
  const t = useTranslations("states.offline");
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return <OfflineState message={t("message")} retry={{ label: t("retry"), onClick: () => router.refresh() }} />;
}
