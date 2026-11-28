"use client";

import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { cn } from "../lib/utils.ts";
import { LogoMark } from "./logo.tsx";

/**
 * How the news lands, said by the tile's colour: blue (the accent) for information,
 * green when it went through, red when it fell through, ink for a warning or a wait.
 */
export type ToastTone = "info" | "success" | "error" | "ink";

const TONES: Record<ToastTone, string> = {
  info: "bg-accent text-surface",
  success: "bg-ok text-surface",
  error: "bg-danger text-surface",
  ink: "bg-ink text-paper",
};

export function ToastTile({ tone, children }: { tone: ToastTone; children?: ReactNode }) {
  return (
    <span
      data-slot="toast-tile"
      data-tone={tone}
      aria-hidden="true"
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-field [&_svg]:pointer-events-none", TONES[tone])}
    >
      {children ?? <LogoMark size={28} />}
    </span>
  );
}

/**
 * Binah Shelf's toasts: the logo in a coloured tile, then « Binah Shelf », the message
 * and its description on the surface, like a notification. The app keeps calling
 * sonner's own `toast.info(message, { description, action })`: only the rendering
 * changes, here, once. Mounted once, in the root layout.
 */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-center"
      closeButton
      gap={10}
      offset={{ top: "calc(16px + env(safe-area-inset-top, 0px))" }}
      mobileOffset={{ top: "calc(12px + env(safe-area-inset-top, 0px))", left: "16px", right: "16px" }}
      containerAriaLabel="Notifications"
      icons={{
        info: <ToastTile tone="info" />,
        success: <ToastTile tone="success" />,
        error: <ToastTile tone="error" />,
        warning: <ToastTile tone="ink" />,
        loading: (
          <ToastTile tone="ink">
            <Loader2Icon className="size-5 animate-spin" />
          </ToastTile>
        ),
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: "Fermer",
        classNames: {
          toast:
            "group/toast relative flex w-[var(--width)] max-w-full items-start gap-3 rounded-dialog bg-surface/95 p-3 pr-11 shadow-glass backdrop-blur-lg backdrop-saturate-150 font-sans text-ink",
          icon: "shrink-0",
          // « Binah Shelf » above every message: the brand name, never translated.
          content:
            "flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5 before:text-[13px] before:font-semibold before:text-accent-strong before:content-['Binah_Shelf']",
          title: "text-[15px] font-medium leading-snug text-ink",
          description: "text-sm leading-normal text-muted",
          actionButton:
            "self-center shrink-0 rounded-button bg-accent px-3.5 py-2 text-[13px] font-semibold text-surface transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          cancelButton:
            "self-center shrink-0 rounded-button px-3.5 py-2 text-[13px] font-semibold text-ink shadow-line hover:bg-mist",
          closeButton:
            "absolute right-2 top-2 flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-mist hover:text-ink focus-visible:outline-2 focus-visible:outline-accent [&_svg]:size-3.5",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
