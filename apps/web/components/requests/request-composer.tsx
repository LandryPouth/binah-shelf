"use client";

import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { MyNotifications } from "@/lib/notifications-client";
import { RequestForm } from "./request-form";

/**
 * Where « Demander un livre » lives (story 11-04, boards Demande and Demande-mobile): beside the
 * requests on a wide screen, a sticky panel; on a phone, a button that opens the same form in the
 * one overlay (a bottom drawer there), closed once the request is published. `whatsapp` (story 11-03):
 * the reader's « Ce qu'on vous envoie », for the form's « Me prévenir sur WhatsApp » line.
 */
export function RequestComposer({ signedIn, whatsapp = null }: { signedIn: boolean; whatsapp?: MyNotifications | null }) {
  const t = useTranslations("requests.form");
  const tShell = useTranslations("shell");
  const [open, setOpen] = useState(false);
  return (
    <>
      <section aria-labelledby="request-form-title" className="hidden rounded-sheet bg-mist p-[30px] desktop:sticky desktop:top-24 desktop:block">
        <h2 id="request-form-title" className="mb-[22px] font-serif text-[30px] leading-none font-normal text-ink">
          {t("label")}
        </h2>
        <RequestForm signedIn={signedIn} whatsapp={whatsapp} />
      </section>
      <div className="desktop:hidden">
        <Button type="button" variant="ink" className="h-12 w-full text-[14.5px]" onClick={() => setOpen(true)}>
          {t("open")}
        </Button>
        <Overlay open={open} onOpenChange={setOpen} title={t("label")} closeLabel={tShell("close")}>
          <div className="pb-2">
            <RequestForm signedIn={signedIn} whatsapp={whatsapp} onDone={() => setOpen(false)} />
          </div>
        </Overlay>
      </div>
    </>
  );
}
