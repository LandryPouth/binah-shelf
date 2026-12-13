"use client";

import { Button } from "@binah/ui/components/button";
import { cn } from "@binah/ui/lib/utils";
import { useFormatter, useNow, useTranslations } from "next-intl";
import type { SaveState } from "@/lib/draft-autosave";

/**
 * The studio's save indicator (story 15-06), always shown, floating with the step bar: « Enregistré »
 * (« il y a 2 s »), « Enregistrement… », « Hors ligne : vos changements seront envoyés », « Échec de
 * l'enregistrement — Réessayer ». Said to screen readers as it changes.
 */
export function SaveIndicator({ state, onRetry, className }: { state: SaveState; onRetry: () => void; className?: string }) {
  const t = useTranslations("studio.saving");
  const format = useFormatter();
  // « Enregistré il y a 2 min » moves on by itself.
  const now = useNow({ updateInterval: 5_000 }).getTime();
  const at = state.kind === "saved" ? state.at : null;
  const dot = cn(
    "size-2 shrink-0 rounded-full",
    state.kind === "saved" ? "bg-ok" : state.kind === "saving" ? "animate-pulse bg-accent" : state.kind === "offline" ? "bg-muted" : "bg-danger",
  );
  return (
    <output data-slot="save-indicator" data-state={state.kind} className={cn("flex min-h-11 items-center gap-2 text-[13px] text-ink-2", className)}>
      <span aria-hidden="true" className={dot} />
      {state.kind === "saved" ? (
        at === null ? (
          t("saved")
        ) : (
          // The moving « il y a N s » is not re-announced every 5 s (review round 3 P3): screen readers hear « Enregistré » once.
          <>
            <span className="sr-only">{t("saved")}</span>
            <span aria-hidden="true">{t("savedAgo", { ago: format.relativeTime(at, Math.max(now, at)) })}</span>
          </>
        )
      ) : state.kind === "saving" ? (
        t("saving")
      ) : state.kind === "offline" ? (
        t("offline")
      ) : (
        <>
          <span className="text-danger">{t("failed")}</span>
          <Button type="button" variant="bare" onClick={onRetry} className="h-11 rounded-full px-3 font-medium text-accent underline-offset-4 hover:underline">
            {t("retry")}
          </Button>
        </>
      )}
    </output>
  );
}
