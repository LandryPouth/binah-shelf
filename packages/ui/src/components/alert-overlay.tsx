"use client";

import type { ReactNode } from "react";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { useReturnFocus } from "../hooks/use-return-focus.ts";
import { cn } from "../lib/utils.ts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "./alert-dialog.tsx";
import { Button } from "./button.tsx";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "./drawer.tsx";

export type AlertOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  /** Runs on confirm, then the overlay closes; answering `false` keeps it open (e.g. a reason still too short). */
  onConfirm: () => unknown;
  /** The confirmation deletes or leaves something: the confirm button is red. */
  destructive?: boolean;
  /**
   * A second way out besides the confirmation (e.g. « Abandonner » beside « Envoyer »): an
   * outlined button between cancel and confirm; it runs and closes. Cancel still stays.
   */
  alternative?: { label: string; onSelect: () => void };
  /** What the confirmation asks for besides yes or no, under the description (e.g. a reason field). */
  children?: ReactNode;
  className?: string;
};

/**
 * A confirmation (`.overlay.alert` of binah.css) with `role="alertdialog"`: a centred
 * window above 700 px, a bottom drawer at ≤ 700 px — mobile never shows a centred
 * modal (user decision, 2026-11-27). The warning lives here, at the moment of the
 * risky action — never as a permanent banner.
 */
export function AlertOverlay({
  open,
  onOpenChange,
  title,
  description,
  cancelLabel,
  confirmLabel,
  onConfirm,
  destructive,
  alternative,
  children,
  className,
}: AlertOverlayProps) {
  const desktop = useIsDesktop();
  const returnFocus = useReturnFocus(open);
  const confirmVariant = destructive ? "destructive" : "default";

  if (desktop) {
    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent
          data-overlay-mode="alert"
          onCloseAutoFocus={returnFocus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "w-[calc(100%-44px)] gap-0 bg-surface p-6.5 shadow-dialog ring-0 data-[size=default]:max-w-[min(520px,calc(100%-44px))] data-[size=default]:sm:max-w-[min(520px,calc(100%-44px))] data-open:animate-bs-pop",
            // Three buttons in a row need more room than two.
            alternative && "data-[size=default]:max-w-[min(720px,calc(100%-44px))] data-[size=default]:sm:max-w-[min(720px,calc(100%-44px))]",
            className,
          )}
        >
          <AlertDialogTitle className={TITLE}>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription className={DESCRIPTION}>{description}</AlertDialogDescription> : null}
          {children ? <div className="mt-4">{children}</div> : null}
          <div data-slot="overlay-footer" className="mt-5.5 flex flex-wrap justify-end gap-2.5 *:h-11.5">
            <AlertDialogCancel variant="outline" className="px-5.5">
              {cancelLabel}
            </AlertDialogCancel>
            {alternative ? (
              <AlertDialogAction variant="outline" className="px-5.5" onClick={alternative.onSelect}>
                {alternative.label}
              </AlertDialogAction>
            ) : null}
            <AlertDialogAction
              variant={confirmVariant}
              className="px-5.5"
              onClick={(event) => {
                if (onConfirm() === false) event.preventDefault();
              }}
            >
              {confirmLabel}
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent
        role="alertdialog"
        aria-modal="true"
        data-overlay-mode="alert-drawer"
        onCloseAutoFocus={returnFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn("rounded-t-drawer bg-surface px-4.5 pt-2.5 pb-5.5 shadow-dialog", className)}
      >
        <DrawerTitle className={TITLE}>{title}</DrawerTitle>
        {description ? <DrawerDescription className={DESCRIPTION}>{description}</DrawerDescription> : null}
        {children ? <div className="mt-4">{children}</div> : null}
        <div data-slot="overlay-footer" className="mt-5.5 flex flex-col-reverse gap-2.5 *:h-11.5 *:w-full">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          {alternative ? (
            <Button
              variant="outline"
              onClick={() => {
                alternative.onSelect();
                onOpenChange(false);
              }}
            >
              {alternative.label}
            </Button>
          ) : null}
          <Button
            variant={confirmVariant}
            onClick={() => {
              if (onConfirm() !== false) onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

const TITLE = "font-serif text-[26px] leading-[1.05] font-normal tracking-[-0.01em]";
const DESCRIPTION = "mt-1.5 text-sm text-muted";
