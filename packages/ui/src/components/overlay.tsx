"use client";

import type { ReactNode } from "react";
import { useReturnFocus } from "../hooks/use-return-focus.ts";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { cn } from "../lib/utils.ts";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog.tsx";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "./drawer.tsx";

export type OverlayProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons. On mobile they stack full width, the last one (the main action) on top. */
  footer?: ReactNode;
  children?: ReactNode;
  /**
   * Label of the close button: visible on desktop; on mobile it is not drawn (the handle and the
   * backdrop close) but stays reachable for keyboards and screen readers, and shows when focused.
   */
  closeLabel: string;
  /** Wider dialog on desktop (680 px instead of 520 px). */
  wide?: boolean;
  className?: string;
};

/**
 * The one overlay of Binah Shelf (`.overlay` / `.dialog` / `.handle` of binah.css): a
 * centred Dialog above 700 px, a bottom Drawer with a handle at ≤ 700 px. Same API at
 * both widths, so a screen never picks between them. Focus is trapped while open and
 * returns to the element that had it; Escape and the backdrop close it.
 */
export function Overlay({ open, onOpenChange, title, description, footer, children, closeLabel, wide, className }: OverlayProps) {
  const desktop = useIsDesktop();
  const returnFocus = useReturnFocus(open);

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-overlay-mode="dialog"
          onCloseAutoFocus={returnFocus}
          closeLabel={closeLabel}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "flex max-h-[calc(100%-48px)] w-full flex-col gap-0 bg-surface p-6.5 shadow-dialog ring-0 data-open:animate-bs-pop",
            // sm: overrides the shadcn default (sm:max-w-sm)
            wide ? "max-w-[min(680px,calc(100%-48px))] sm:max-w-[min(680px,calc(100%-48px))]" : "max-w-[min(520px,calc(100%-48px))] sm:max-w-[min(520px,calc(100%-48px))]",
            className,
          )}
        >
          <div className="pr-12">
            <DialogTitle className="font-serif text-[30px] leading-[1.05] font-normal tracking-[-0.01em]">{title}</DialogTitle>
            {description ? <DialogDescription className="mt-1.5 text-sm text-muted">{description}</DialogDescription> : null}
          </div>
          <div data-slot="overlay-body" className="mt-4 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain">
            {children}
          </div>
          {footer ? (
            <div data-slot="overlay-footer" className="mt-5.5 flex justify-end gap-2.5">
              {footer}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent
        data-overlay-mode="drawer"
        onCloseAutoFocus={returnFocus}
        className={cn("data-[vaul-drawer-direction=bottom]:max-h-[88%] rounded-t-drawer bg-surface px-4.5 pt-2.5 pb-5.5 shadow-dialog", className)}
      >
        <DrawerTitle className="font-serif text-[30px] leading-[1.05] font-normal tracking-[-0.01em]">{title}</DrawerTitle>
        {description ? <DrawerDescription className="mt-1.5 text-sm text-muted">{description}</DrawerDescription> : null}
        <div data-slot="overlay-body" className="mt-4 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain">
          {children}
        </div>
        {footer ? (
          <div data-slot="overlay-footer" className="mt-5.5 flex flex-col-reverse gap-2.5 *:w-full">
            {footer}
          </div>
        ) : null}
        {/* Last in the tab order: a screen reader on a phone cannot drag the handle or reach the backdrop. */}
        <DrawerClose
          data-slot="overlay-drawer-close"
          className="sr-only rounded-full bg-mist font-medium text-ink focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-3 focus-visible:inline-flex focus-visible:h-11 focus-visible:items-center focus-visible:px-4 focus-visible:ring-2 focus-visible:ring-accent"
        >
          {closeLabel}
        </DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}
