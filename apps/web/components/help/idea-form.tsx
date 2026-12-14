"use client";

import { charLength } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Textarea } from "@binah/ui/components/textarea";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { IDEA_RULES, type IdeaSendError, ideaTextFits, sendIdea, tidyIdeaText } from "@/lib/ideas";
import { routes } from "@/lib/navigation";
import { useOverlays } from "@/lib/overlays";

/** Where the sign-in modal comes back to: the form itself (spec: `next=/help#idee`). */
export const IDEA_NEXT = `${routes.help}#idee`;

/**
 * « Une idée ? » of `/help` (story 10-01): a shadcn Textarea with the characters left and
 * « Envoyer ». Signed out (or the session gone meanwhile), « Envoyer » opens the sign-in modal
 * with `next` back to the form; nothing is sent. The button stays disabled while sending, so a
 * double tap sends once (the API also folds the same text within a minute into one row).
 */
export function IdeaForm({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("ideas");
  const { openModal } = useOverlays();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const fieldId = useId();
  const hintId = useId();
  const length = charLength(tidyIdeaText(text));
  const left = IDEA_RULES.textMax - length;
  const fits = ideaTextFits(text);

  const signIn = () => openModal("login", { next: IDEA_NEXT });
  const errorOf = (error: Exclude<IdeaSendError, "signedOut">) => t(`errors.${error}`);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (!signedIn) {
      signIn();
      return;
    }
    if (!fits) return;
    setSending(true);
    const outcome = await sendIdea(text, routes.help);
    setSending(false);
    if (outcome.ok) {
      setText("");
      toast.success(t("sent"));
      return;
    }
    if (outcome.error === "signedOut") signIn();
    else toast.error(errorOf(outcome.error));
  }

  return (
    <section id="idee" aria-labelledby="idea-title" className="mt-14 grid scroll-mt-24 gap-5 desktop:mt-20 desktop:grid-cols-[260px_minmax(0,1fr)] desktop:gap-14">
      <div>
        <h2 id="idea-title" className="font-serif text-[28px] leading-[1.05] text-ink desktop:text-[36px]">{t("title")}</h2>
        <p className="mt-2 text-[14px] text-muted">{t("lead")}</p>
      </div>
      <form onSubmit={submit} className="border-t-2 border-ink pt-5" noValidate>
        <Label htmlFor={fieldId} className="text-[14px] font-semibold text-ink">{t("label")}</Label>
        <Textarea
          id={fieldId}
          name="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("placeholder")}
          aria-describedby={hintId}
          aria-invalid={left < 0 || undefined}
          rows={4}
          className="mt-2 min-h-28 max-w-[720px] bg-surface text-[15px]"
        />
        <div className="mt-3 flex max-w-[720px] flex-wrap items-center justify-between gap-3">
          <p id={hintId} aria-live="polite" className={left < 0 ? "text-[13px] text-danger" : "text-[13px] text-muted"}>
            {length > 0 && length < IDEA_RULES.textMin ? t("min", { count: IDEA_RULES.textMin }) : t("left", { count: left })}
          </p>
          <Button type="submit" variant="ink" disabled={sending || (signedIn && !fits)} className="h-11 px-6">
            {t("send")}
          </Button>
        </div>
      </form>
    </section>
  );
}
