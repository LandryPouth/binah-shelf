"use client";

import type { ReactNode } from "react";
import { useReturnFocus } from "../hooks/use-return-focus.ts";
import { useIsDesktop } from "../hooks/use-is-desktop.ts";
import { cn } from "../lib/utils.ts";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./dialog.tsx";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "./drawer.tsx";
import { ScrollArea } from "./scroll-area.tsx";

/**
 * How the overlay closes. By default it does, and `closeLabel` names its close button. With
 * `dismissible={false}` (story 13-03, the terms to accept) nothing closes it but its own buttons:
 * no Escape, backdrop, swipe or close button.
 */
type Closing =
  | {
      dismissible?: true;
      /**
       * Label of the close button. It is never drawn (Escape, the backdrop and the drawer's handle
       * close) but stays reachable for keyboards and screen readers, and shows when focused.
       */
      closeLabel: string;
    }
  | { dismissible: false; closeLabel?: undefined };

export type OverlayProps = Closing & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons. On mobile they stack full width, the last one (the main action) on top. */
  footer?: ReactNode;
  children?: ReactNode;
  /** Wider dialog on desktop (680 px instead of 520 px). */
  wide?: boolean;
  /**
   * Desktop only: `center`, the dialog (a decision, a form); `side`, a full-height panel
   * against the right edge (a list to keep beside the page: the shelf, the cart). Mobile
   * is the same bottom drawer either way.
   */
  placement?: "center" | "side";
  className?: string;
};

/** The title of every overlay: the serif of the boards, large, with room to breathe. */
const titleClass = "font-serif text-[34px] leading-[1.02] font-normal tracking-[-0.01em] text-balance text-ink desktop:text-[38px]";
/**
 * The body scrolls (a ScrollArea) from one edge of the panel to the other, so its bar sits flush
 * on the panel's right edge, never inside its margin (story 01-07). The panel has no horizontal
 * padding: the gutter is on the head, the viewport's content and the footer. `py-1` leaves the
 * focus rings of the fields room to show whole. The viewport's content is a block, so a long
 * line wraps instead of widening it.
 */
const bodyClass = "flex min-h-0 flex-col";
const bodyViewportClass = "h-auto min-h-0 flex-1 py-1 [&>div]:block!";
/** The gutter of the desktop panel and of the mobile drawer. */
const dialogGutter = "px-10";
const drawerGutter = "px-6";
const descriptionClass = "mt-2.5 text-[14.5px] text-muted";
/**
 * No close button is drawn (Escape, the backdrop and, on mobile, the handle close). One
 * stays last in the tab order for keyboards and screen readers, and shows when focused.
 */
export const hiddenClose =
  "sr-only rounded-full bg-mist font-medium text-ink focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-3 focus-visible:inline-flex focus-visible:h-11 focus-visible:items-center focus-visible:px-4 focus-visible:ring-2 focus-visible:ring-accent";

/** Keeps an overlay that cannot be dismissed open: the event that would close it is refused. */
const stayOpen = (event: Event) => event.preventDefault();

/**
 * The one overlay of Binah Shelf (`.overlay` / `.dialog` / `.handle` of binah.css): a
 * centred Dialog above 700 px, a bottom Drawer with a handle at ≤ 700 px. Same API at
 * both widths, so a screen never picks between them. Focus is trapped while open and
 * returns to the element that had it; Escape and the backdrop close it.
 */
export function Overlay({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  closeLabel,
  dismissible = true,
  wide,
  placement = "center",
  className,
}: OverlayProps) {
  const desktop = useIsDesktop();
  const returnFocus = useReturnFocus(open);

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-overlay-mode={placement === "side" ? "panel" : "dialog"}
          onCloseAutoFocus={returnFocus}
          showCloseButton={false}
          {...(dismissible ? {} : { onEscapeKeyDown: stayOpen, onInteractOutside: stayOpen })}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "flex w-full flex-col gap-0 bg-surface px-0 pt-10 pb-9 shadow-dialog ring-0",
            placement === "side"
              ? // Against the right edge, full height, sliding in.
                "top-0 right-0 left-auto h-full max-h-none translate-x-0 translate-y-0 rounded-none rounded-l-dialog data-open:animate-in data-open:slide-in-from-right data-closed:animate-out data-closed:slide-out-to-right"
              : "max-h-[calc(100%-48px)] data-open:animate-bs-pop",
            // sm: overrides the shadcn default (sm:max-w-sm)
            placement === "side"
              ? "max-w-[min(440px,calc(100%-48px))] sm:max-w-[min(440px,calc(100%-48px))]"
              : wide
                ? "max-w-[min(680px,calc(100%-48px))] sm:max-w-[min(680px,calc(100%-48px))]"
                : "max-w-[min(520px,calc(100%-48px))] sm:max-w-[min(520px,calc(100%-48px))]",
            className,
          )}
        >
          <div className={dialogGutter}>
            <DialogTitle className={titleClass}>{title}</DialogTitle>
            {description ? <DialogDescription className={descriptionClass}>{description}</DialogDescription> : null}
          </div>
          <ScrollArea
            data-slot="overlay-body"
            className={cn("mt-7", bodyClass, placement === "side" && "flex-1")}
            viewportClassName={cn(bodyViewportClass, dialogGutter)}
          >
            {children}
          </ScrollArea>
          {footer ? (
            <div data-slot="overlay-footer" className={cn("mt-7 flex justify-end gap-2.5", dialogGutter)}>
              {footer}
            </div>
          ) : null}
          {dismissible ? (
            <DialogClose data-slot="overlay-close" className={hiddenClose}>
              {closeLabel}
            </DialogClose>
          ) : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <OverlayDrawer
      open={open}
      onOpenChange={onOpenChange}
      {...(dismissible ? { closeLabel: closeLabel ?? "" } : { dismissible: false as const })}
      title={title}
      titleClassName={cn(titleClass, "mt-3", drawerGutter)}
      className={cn(
        "data-[vaul-drawer-direction=bottom]:max-h-[90%] rounded-t-drawer bg-surface px-0 pt-3 pb-[calc(28px+env(safe-area-inset-bottom))] shadow-dialog",
        className,
      )}
    >
      {description ? <DrawerDescription className={cn(descriptionClass, drawerGutter)}>{description}</DrawerDescription> : null}
      <ScrollArea data-slot="overlay-body" className={cn("mt-6", bodyClass, !dismissible && "flex-1")} viewportClassName={cn(bodyViewportClass, drawerGutter)}>
        {children}
      </ScrollArea>
      {footer ? (
        <div data-slot="overlay-footer" className={cn("mt-6 flex flex-col-reverse gap-2.5 *:w-full", drawerGutter)}>
          {footer}
        </div>
      ) : null}
    </OverlayDrawer>
  );
}

export type OverlayDrawerProps = Closing & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The drawer's name: drawn with `titleClassName`, or read only (`sr-only`). */
  title: ReactNode;
  titleClassName?: string;
  className?: string;
  /** `data-slot` of the drawer's panel, for a drawer with a layout of its own. */
  slot?: string;
  /** Where the focus goes on open (by default the first focusable element). */
  onOpenAutoFocus?: (event: Event) => void;
  children?: ReactNode;
};

/**
 * The mobile branch of `Overlay`, for a drawer that lays out its own content (the phone's
 * search drawer, story 06-05): the same vaul bottom drawer with its handle, focus trapped,
 * Escape, the backdrop and a swipe close it, focus back on the element that opened it, and
 * the never-drawn close button last in the tab order. One implementation of those rules.
 */
export function OverlayDrawer({
  open,
  onOpenChange,
  title,
  titleClassName,
  closeLabel,
  dismissible = true,
  className,
  slot,
  onOpenAutoFocus,
  children,
}: OverlayDrawerProps) {
  const returnFocus = useReturnFocus(open);
  return (
    <Drawer open={open} onOpenChange={onOpenChange} dismissible={dismissible} autoFocus>
      <DrawerContent
        data-overlay-mode="drawer"
        {...(slot ? { "data-slot": slot } : {})}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={returnFocus}
        // Nothing to drag: the handle is not drawn either.
        className={cn(className, !dismissible && "[&>[data-slot=drawer-handle]]:hidden")}
      >
        <DrawerTitle className={titleClassName}>{title}</DrawerTitle>
        {children}
        {/* Last in the tab order: a screen reader on a phone cannot drag the handle or reach the backdrop. */}
        {dismissible ? (
          <DrawerClose data-slot="overlay-drawer-close" className={hiddenClose}>
            {closeLabel}
          </DrawerClose>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
