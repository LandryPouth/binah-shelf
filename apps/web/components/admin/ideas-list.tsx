"use client";

import type { Idea } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { EmptyState } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { markIdeaRead } from "@/lib/ideas";
import { actionClass, kindClass, rowClass } from "./desk-row";

/** « il y a 2 h »: minutes under an hour, hours under two days, then days. */
function useAgo(now: number) {
  const t = useTranslations("adminIdeas.ago");
  return (at: string) => {
    const minutes = Math.floor(Math.max(0, now - Date.parse(at)) / 60_000);
    if (minutes < 1) return t("now");
    if (minutes < 60) return t("minutes", { count: minutes });
    const hours = Math.floor(minutes / 60);
    return hours < 48 ? t("hours", { count: hours }) : t("days", { count: Math.floor(hours / 24) });
  };
}

/**
 * The desk's « Idées » (story 10-01), in the guichet's row layout (board Admin-guichet): the kind
 * (« Idée », « Lue »), the text as plain text (a link or HTML in it is never rendered), « Aïcha N. · lecteur ·
 * il y a 2 h », the page it came from, « Marquer lue ». Unread first (the API's order). A mark is
 * shown at once, then the router refreshes so the tab's count follows; marking twice is harmless.
 */
export function IdeasList({ initial, now }: { initial: readonly Idea[]; now: number }) {
  const t = useTranslations("adminIdeas");
  const router = useRouter();
  const ago = useAgo(now);
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  if (initial.length === 0)
    return <EmptyState art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} className="border-t-2 border-ink" />;

  async function markRead(idea: Idea) {
    setBusy(idea.id);
    const outcome = await markIdeaRead(idea.id);
    setBusy(null);
    if (outcome.ok) {
      setReadIds((ids) => new Set(ids).add(idea.id));
      toast.success(t("readToast"));
      router.refresh();
      return;
    }
    if (outcome.error === "signedOut") router.refresh();
    else toast.error(t(`errors.${outcome.error}`));
  }

  return (
    <ul aria-label={t("list")} className="border-t-2 border-ink">
      {initial.map((idea) => {
        const read = idea.readAt !== null || readIds.has(idea.id);
        const role = t(`roles.${idea.role}`);
        const name = idea.author.deleted || !idea.author.name ? t("deleted") : idea.author.name;
        return (
          <li key={idea.id} data-read={read || undefined} className={rowClass}>
            <span className={cn(kindClass, read ? "text-muted" : "text-accent-strong")}>{read ? t("read") : t("kind")}</span>
            <span className="min-w-0">
              <p className={cn("text-[15.5px] leading-relaxed break-words whitespace-pre-line", read ? "text-ink-2" : "text-ink")}>{idea.text}</p>
              <span className="mt-1.5 block text-[13px] text-muted">
                {t("byline", { name, role, ago: ago(idea.createdAt) })}
                {idea.locale ? ` · ${t(`languages.${idea.locale}`)}` : null}
              </span>
            </span>
            <span className="min-w-0 truncate font-mono text-[12.5px] text-muted">{idea.page ? t("page", { page: idea.page }) : null}</span>
            <span className="flex wide:justify-end">
              {read ? null : (
                <Button
                  variant="outline"
                  className={actionClass}
                  disabled={busy === idea.id}
                  aria-label={t("markReadNamed", { text: idea.text.length > 60 ? `${idea.text.slice(0, 60)}…` : idea.text })}
                  onClick={() => markRead(idea)}
                >
                  {t("markRead")}
                </Button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
