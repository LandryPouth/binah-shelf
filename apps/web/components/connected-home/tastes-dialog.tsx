"use client";

import type { ReaderTaste } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { Toggle } from "@binah/ui/components/toggle";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { saveTastes, TASTES, type TastesError } from "@/lib/connected-home";

/** The chips of a taste, on the home (read-only) and in the dialog (toggles). */
export const tasteChip = "h-9 rounded-full px-3.5 text-[13.5px] font-medium shadow-line";

const OpenTastes = createContext<(() => void) | null>(null);

/**
 * « Vos goûts » (board Accueil-connecte-gouts-mobile; a drawer on a phone, the same dialog on a
 * desktop): the 9 tastes as toggle chips, the sentence of owner decision 5, « Plus tard » and
 * « Mettre à jour ». Saved, the page is read again: the picks change at once (outside the weekly
 * stability). Any button of the home opens it (`TastesButton`).
 */
export function TastesProvider({ tastes, children }: { tastes: readonly ReaderTaste[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openTastes = useCallback(() => setOpen(true), []);
  return (
    <OpenTastes.Provider value={openTastes}>
      {children}
      {/* Mounted while open only: each opening starts from the saved tastes. */}
      {open ? <TastesDialog saved={tastes} onClose={() => setOpen(false)} /> : null}
    </OpenTastes.Provider>
  );
}

function TastesDialog({ saved, onClose }: { saved: readonly ReaderTaste[]; onClose: () => void }) {
  const t = useTranslations("connectedHome.tastes");
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<ReaderTaste>>(() => new Set(saved));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TastesError | null>(null);

  const toggle = (taste: ReaderTaste, pressed: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (pressed) next.add(taste);
      else next.delete(taste);
      return next;
    });

  async function update() {
    setSaving(true);
    setError(null);
    const outcome = await saveTastes(TASTES.filter((taste) => chosen.has(taste)));
    setSaving(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <Overlay
      open
      onOpenChange={(next) => (next ? null : onClose())}
      title={t("title")}
      description={t("description")}
      closeLabel={t("close")}
      footer={
        <>
          <Button variant="outline" size="lg" className="rounded-full px-5" onClick={onClose}>
            {t("later")}
          </Button>
          <Button variant="ink" size="lg" className="rounded-full px-5" disabled={saving} onClick={() => void update()}>
            {saving ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
      <div role="group" aria-label={t("group")} className="flex flex-wrap gap-2">
        {TASTES.map((taste) => (
          <Toggle
            key={taste}
            pressed={chosen.has(taste)}
            onPressedChange={(pressed) => toggle(taste, pressed)}
            className={cn(tasteChip, "bg-surface text-ink-2 data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:shadow-none hover:data-[state=on]:bg-ink-2")}
          >
            {t(`names.${taste}`)}
          </Toggle>
        ))}
      </div>
      <p className="mt-6 text-[13.5px] leading-relaxed text-muted">{t("privacy")}</p>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {t(`errors.${error}`)}
        </p>
      ) : null}
    </Overlay>
  );
}

/** A button of the home that opens « Vos goûts » (« Pourquoi ? », « Affiner mes goûts », « Dites-nous… »). */
export function TastesButton({ children, className, variant = "outline" }: { children: ReactNode; className?: string; variant?: "outline" | "ink" | "link" }) {
  const open = useContext(OpenTastes);
  const style = useMemo(() => (variant === "link" ? "h-auto p-0 text-[13.5px] font-medium text-accent-strong underline-offset-4" : "rounded-full px-4"), [variant]);
  return (
    <Button type="button" variant={variant} size={variant === "link" ? "default" : "sm"} className={cn(style, className)} onClick={() => open?.()}>
      {children}
    </Button>
  );
}
