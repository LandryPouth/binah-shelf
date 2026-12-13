"use client";

import { Button, buttonVariants } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { TapRow } from "@binah/ui/components/tap-row";
import { Link } from "@/i18n/navigation";
import { type ReactNode, useState } from "react";

/** One row of the phone's book page and the drawer it opens. */
export type BookSheet = {
  key: string;
  /** The row's grey key (« L’exemplaire ») */
  label: string;
  /** The row's value, one line (a node, so a shop's words carry their own `lang`). */
  value: ReactNode;
  /** The row's right-aligned extra (« 240 p. »). */
  extra?: string;
  /** The drawer's title and description. */
  title: string;
  description?: string;
  children?: ReactNode;
  /** The drawer's one action: a button that closes it, or a link. */
  action?: { label: string; href?: string };
};

const ACTION = "h-12 px-5.5 text-[15px] no-underline";

/**
 * The phone's rows (board Livre-mobile): « Résumé », « Le livre », each opening its detail in the
 * one Overlay (a bottom drawer at this width). The desktop shows the same content on the page,
 * so these rows are hidden there. No sheet: no rows.
 */
export function BookSheets({ sheets, closeLabel }: { sheets: BookSheet[]; closeLabel: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  if (sheets.length === 0) return null;
  return (
    <div data-slot="book-rows" className="mt-1 desktop:hidden">
      {sheets.map((sheet) => (
        <TapRow key={sheet.key} label={sheet.label} value={sheet.value} extra={sheet.extra} onClick={() => setOpen(sheet.key)} />
      ))}
      {sheets.map((sheet) => (
        <Overlay
          key={sheet.key}
          open={open === sheet.key}
          onOpenChange={(next) => setOpen(next ? sheet.key : null)}
          title={sheet.title}
          description={sheet.description}
          closeLabel={closeLabel}
          footer={
            sheet.action ? (
              sheet.action.href ? (
                <Link href={sheet.action.href} className={buttonVariants({ variant: "ink", className: ACTION })}>
                  {sheet.action.label}
                </Link>
              ) : (
                <Button type="button" variant="ink" onClick={close} className={ACTION}>
                  {sheet.action.label}
                </Button>
              )
            ) : undefined
          }
        >
          {sheet.children}
        </Overlay>
      ))}
    </div>
  );
}
