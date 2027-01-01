"use client";

import type { BookPageTitle } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link, useRouter } from "@/i18n/navigation";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { bookHref } from "@/lib/search";
import { removeTitleAlias } from "@/lib/title-aliases";
import { useTitleLanguage } from "./title-alias";

/** Loaded for the admin only. */
const JoinTitles = dynamic(() => import("./join-titles").then((module) => module.JoinTitles), { ssr: false });

/**
 * Under the book's title on its page (story 15-03): « Paru en anglais sous le titre *Houseboy* »,
 * one line per live title in another language, the title a link to the linked book while it is on
 * sale. Seen by an admin, each line has « Retirer ce titre » (confirmed in an AlertOverlay): the
 * title is then never matched nor written again. Nothing to do day to day: no queue, no admin page.
 * `join` (story 15-16): the book whose title may be joined with another; the admin then has « Réunir
 * avec un autre titre », other titles or none, while the book has no partner (that one is removed first).
 * A join or a removal takes the button used away with the page read again: the focus, left on the
 * page's top, goes to the admin's block, so the keyboard goes on from there; to the page's title when the
 * block is left empty.
 */
export function BookTitles({ titles, admin, join }: { titles: BookPageTitle[]; admin: boolean; join: { slug: string; author: string } | null }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  const router = useRouter();
  const [asking, setAsking] = useState<BookPageTitle | null>(null);
  const [busy, setBusy] = useState(false);
  const block = useRef<HTMLDivElement>(null);
  const pageRead = useRef(false);
  const expectPage = () => void (pageRead.current = true);
  const joinable = admin && join && !titles.some((title) => title.separates) ? join : null;
  const empty = titles.length === 0 && !joinable;
  useEffect(() => {
    if (!pageRead.current) return;
    pageRead.current = false;
    // Only a focus that was lost: never one the admin has moved meanwhile.
    if (document.activeElement !== document.body) return;
    (empty ? document.querySelector<HTMLElement>("h1") : block.current)?.focus();
  }, [titles, empty]);
  // The admin's block stays, empty or not: it is where the focus goes.
  if (titles.length === 0 && !admin) return null;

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
    expectPage();
    router.refresh();
  }

  const list = (
    <>
      {titles.length > 0 ? (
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
      ) : null}
      {joinable ? <JoinTitles key={joinable.slug} slug={joinable.slug} author={joinable.author} onPageRead={expectPage} /> : null}
    </>
  );
  if (!admin) return list;

  return (
    <>
      <div ref={block} tabIndex={-1} role="group" aria-label={t("listLabel")} className={cn("rounded-sm", focusRing)}>
        {list}
      </div>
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
    </>
  );
}
