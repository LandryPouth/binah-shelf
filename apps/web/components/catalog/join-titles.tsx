"use client";

import type { TitleCandidate, TitleCandidates } from "@binah/openapi-client";
import { AlertOverlay } from "@binah/ui/components/alert-overlay";
import { Button } from "@binah/ui/components/button";
import { Overlay } from "@binah/ui/components/overlay";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import { joinTitles, readTitleCandidates } from "@/lib/title-aliases";
import { useTitleLanguage } from "./title-alias";

type List = { status: "loading" } | { status: "failed" | "secondFactor" } | ({ status: "ready" } & TitleCandidates);

/**
 * « Réunir avec un autre titre » (story 15-16), an admin under a book's title: the books by the same
 * author in the other language, one button each (a drawer on a phone, a window on a computer, its
 * own scroll bar at the edge: `Overlay`), then the confirmation. Nothing is typed. The list is read
 * on opening, and again, with the page under it, when the pick is refused (joined or deleted
 * meanwhile). The API decides; the list stays open under the confirmation, so « Annuler » comes back
 * to the book picked. `onPageRead`: told before the page is read again, which can take this button
 * away.
 */
export function JoinTitles({ slug, author, onPageRead }: { slug: string; author: string; onPageRead: () => void }) {
  const t = useTranslations("titleAlias");
  const language = useTitleLanguage();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<List>({ status: "loading" });
  const [picked, setPicked] = useState<TitleCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  // Only the latest read is shown: a list closed and opened again may answer out of order.
  const reads = useRef(0);

  async function read() {
    const mine = ++reads.current;
    setList({ status: "loading" });
    const answer = await readTitleCandidates(slug);
    if (mine !== reads.current) return;
    if (answer.ok) return setList({ status: "ready", ...answer.list });
    if (answer.error === "signedOut") return router.refresh();
    setList({ status: answer.error });
  }

  async function join(other: TitleCandidate) {
    setBusy(true);
    const answer = await joinTitles(slug, other.slug);
    setBusy(false);
    if (answer.ok) {
      toast.success(t("joined"));
      setOpen(false);
      onPageRead();
      return router.refresh();
    }
    if (answer.error === "signedOut") return router.refresh();
    if (answer.error === "secondFactor") return void toast.error(t("secondFactor"));
    if (answer.error === "failed") return void toast.error(t("joinFailed"));
    toast.error(t("joinRefused"));
    onPageRead();
    router.refresh();
    void read();
  }

  const otherLanguage = list.status === "ready" && (list.language === "fr" || list.language === "en") ? (list.language === "fr" ? "en" : "fr") : null;
  const title = list.status === "ready" ? list.title : "";

  return (
    <>
      <Button
        variant="link"
        type="button"
        className="h-11 px-0 text-[13px]"
        onClick={() => {
          setOpen(true);
          void read();
        }}
      >
        {t("join")}
      </Button>
      <Overlay
        open={open}
        onOpenChange={setOpen}
        title={otherLanguage ? t("sameBook", { language: language(otherLanguage) }) : t("join")}
        description={t("byAuthor", { author })}
        closeLabel={t("close")}
      >
        {list.status === "loading" ? (
          <p role="status" className="text-[14.5px] text-muted">
            {t("loading")}
          </p>
        ) : list.status !== "ready" ? (
          <p role="alert" className="text-[14.5px] text-danger">
            {list.status === "secondFactor" ? t("secondFactor") : t("loadFailed")}
          </p>
        ) : list.items.length === 0 ? (
          <p className="text-[14.5px] text-muted">{t("noCandidates")}</p>
        ) : (
          <ul data-slot="title-candidates" className="border-t border-line">
            {list.items.map((item) => (
              <li key={item.slug} className="border-b border-line">
                <Button
                  variant="bare"
                  type="button"
                  className="flex min-h-12 w-full flex-col items-start justify-center gap-0.5 rounded-sm py-2.5 text-left break-words hover:text-accent-strong disabled:cursor-default disabled:text-muted"
                  disabled={item.joinedWith !== null}
                  // Never `disabled` while busy: the focus comes back to this button as the confirmation closes.
                  aria-disabled={busy || undefined}
                  onClick={() => !busy && setPicked(item)}
                >
                  <span className="font-serif text-[20px] leading-tight">{item.title}</span>
                  {item.joinedWith !== null ? <span className="text-[12.5px]">{t("joinedWith", { title: item.joinedWith })}</span> : null}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Overlay>
      <AlertOverlay
        open={picked !== null}
        onOpenChange={(next) => !next && setPicked(null)}
        title={t("joinTitle", { title, other: picked?.title ?? "" })}
        description={t("joinDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("joinConfirm")}
        onConfirm={() => void (picked && join(picked))}
      />
    </>
  );
}
