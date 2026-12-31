"use client";

import type { BookPageTitle } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { bookHref } from "@/lib/search";
import { removeTitleAlias } from "@/lib/title-aliases";
import { useTitleLanguage } from "./title-alias";

/**
 * Under the book's title on its page (story 15-03): « Paru en anglais sous le titre *Houseboy* »,
 * one line per live title in another language, the title a link to the linked book while it is on
 * sale. Seen by an admin, each line has « Retirer ce titre » (confirmed in an AlertOverlay): the
 * title is then never matched nor written again. Nothing to do day to day: no queue, no admin page.
 */
export function BookTitles({ titles, admin }: { titles: BookPageTitle[]; admin: boolean }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  const router = useRouter();
  const [asking, setAsking] = useState<BookPageTitle | null>(null);
  const [busy, setBusy] = useState(false);
  if (titles.length === 0) return null;

  async function remove(title: BookPageTitle) {
    setBusy(true);
    const answer = await removeTitleAlias(title.id);
    setBusy(false);
    setAsking(null);
    if (!answer.ok) {
      if (answer.error === "signedOut") return router.refresh();
      return void toast.error(answer.error === "secondFactor" ? t("secondFactor") : t("failed"));
    }
    toast.success(t("removed"));
    router.refresh();
  }

  return (
    <>
      <ul aria-label={t("listLabel")} className="mt-2 flex flex-col gap-1 text-[14px] text-ink-2">
        {titles.map((title) => (
          <li key={title.id} data-slot="book-title-alias" className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span>
              {t.rich("publishedAs", {
                language: language(title.language),
                title: title.title,
                i: (chunks) =>
                  title.linkedSlug ? (
                    <Link href={bookHref(title.linkedSlug)} className={cn("rounded-sm text-ink underline underline-offset-4", focusRing)}>
                      <i>{chunks}</i>
                    </Link>
                  ) : (
                    <i>{chunks}</i>
                  ),
              })}
            </span>
            {admin ? (
              <Button variant="link" type="button" className="h-11 px-0 text-[13px] text-danger" onClick={() => setAsking(title)}>
                {t("remove")}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {admin ? (
        <AlertOverlay
          open={asking !== null}
          onOpenChange={(open) => !open && !busy && setAsking(null)}
          title={t("removeTitle", { title: asking?.title ?? "" })}
          // The book's own other title (story 15-12): removing it makes two books of one.
          description={asking?.separates ? t("separatesDescription", { title: asking.title }) : t("removeDescription")}
          cancelLabel={t("cancel")}
          confirmLabel={t("remove")}
          destructive
          onConfirm={() => asking && void remove(asking)}
        />
      ) : null}
    </>
  );
}
