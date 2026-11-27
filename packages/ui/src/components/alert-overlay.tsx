"use client";

import type { ReactNode } from "react";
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

export type AlertOverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** The confirmation deletes or leaves something: the confirm button is red. */
  destructive?: boolean;
  className?: string;
};

/**
 * A confirmation (`.overlay.alert` of binah.css): a small centred window at every
 * width, even on mobile, with `role="alertdialog"`. The warning lives here, at the
 * moment of the risky action — never as a permanent banner.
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
  className,
}: AlertOverlayProps) {
  const returnFocus = useReturnFocus(open);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        data-overlay-mode="alert"
        onCloseAutoFocus={returnFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "w-[calc(100%-44px)] max-w-130 gap-0 bg-surface p-5.5 shadow-dialog ring-0 data-[size=default]:max-w-[min(520px,calc(100%-44px))] data-[size=default]:sm:max-w-[min(520px,calc(100%-44px))] desktop:p-6.5 data-open:animate-bs-pop",
          className,
        )}
      >
        <AlertDialogTitle className="font-serif text-[26px] leading-[1.05] font-normal tracking-[-0.01em]">{title}</AlertDialogTitle>
        {description ? <AlertDialogDescription className="mt-1.5 text-sm text-muted">{description}</AlertDialogDescription> : null}
        <div data-slot="overlay-footer" className="mt-5.5 flex flex-col-reverse gap-2.5 *:h-11.5 *:w-full desktop:flex-row desktop:justify-end desktop:*:w-auto">
          <AlertDialogCancel variant="outline" className="px-5.5">
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} className="px-5.5" onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
