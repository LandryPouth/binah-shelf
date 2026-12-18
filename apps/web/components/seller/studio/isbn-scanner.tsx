"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { ScanBarcodeIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { canScanBarcodes, startBarcodeScan } from "@/lib/barcode-scan";

type IsbnScannerProps = {
  /** The ISBN read, as if typed: 15-07's lookup follows. */
  onIsbn: (isbn: string) => void;
  /** Permission refused or no camera: the field says it. */
  onUnavailable: () => void;
  /**
   * The ISBN field's id: after a code found or « Caméra indisponible », the focus goes there
   * (« Scanner » may disappear once the sheet locks, and the ISBN is typed there).
   */
  fieldId: string;
};

/**
 * « Scanner » beside the ISBN field (story 15-10), shown only where the browser can scan
 * (`BarcodeDetector` with `ean_13`, and a camera). It opens the one overlay with the rear
 * camera's live view and a frame to aim at. The camera runs only while the video is shown: it
 * stops on « Annuler », on any close, on a code found and when the page is hidden.
 */
export function IsbnScanner({ onIsbn, onUnavailable, fieldId }: IsbnScannerProps) {
  const t = useTranslations("isbnFirst.scan");
  const [supported, setSupported] = useState(false);
  const [open, setOpen] = useState(false);
  const handlers = useRef({ onIsbn, onUnavailable });
  handlers.current = { onIsbn, onUnavailable };

  useEffect(() => {
    let live = true;
    void canScanBarcodes().then((can) => {
      if (live) setSupported(can);
    });
    return () => {
      live = false;
    };
  }, []);

  // The camera runs while the overlay is open and its video is there: closed (« Annuler »,
  // Escape, the backdrop, a code found), every track stops at once, without waiting for the
  // overlay's exit animation.
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const focusField = useRef(false);
  useEffect(() => {
    if (!open || !video) return;
    return startBarcodeScan(video, {
      onIsbn: (isbn) => {
        focusField.current = true;
        setOpen(false);
        handlers.current.onIsbn(isbn);
      },
      onUnavailable: () => {
        focusField.current = true;
        setOpen(false);
        handlers.current.onUnavailable();
      },
      onHidden: () => setOpen(false),
    });
  }, [open, video]);

  // Closed by a code found or « Caméra indisponible »: the field takes the focus. This effect runs
  // in the same commit as the overlay's return of the focus to « Scanner », after it (a child's
  // effects run first), so the field wins without a timer.
  useEffect(() => {
    if (open || !focusField.current) return;
    focusField.current = false;
    document.getElementById(fieldId)?.focus();
  }, [open, fieldId]);

  if (!supported) return null;
  return (
    <>
      <Button variant="link" type="button" className="h-auto gap-1 px-0 py-1 text-[13px]" aria-label={t("label")} onClick={() => setOpen(true)}>
        <ScanBarcodeIcon aria-hidden="true" className="size-4" />
        {t("button")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("description")}
        closeLabel={t("close")}
        footer={
          <Button variant="outline" type="button" className="h-11 w-full desktop:w-auto" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
        }
      >
        <div data-slot="isbn-scanner" className="relative mx-6 aspect-[3/4] overflow-hidden rounded-dialog bg-ink desktop:mx-10 desktop:aspect-video">
          <video ref={setVideo} data-slot="isbn-scanner-video" muted playsInline autoPlay aria-hidden="true" className="size-full object-cover" />
          {/* The frame to aim at: a barcode is wide and low. */}
          <span aria-hidden="true" className="absolute inset-x-[12%] top-1/2 h-[28%] -translate-y-1/2 rounded-field border-2 border-paper" />
        </div>
      </Overlay>
    </>
  );
}
