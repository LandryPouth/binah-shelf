"use client";

import type { DraftSummary } from "@binah/openapi-client";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { Link } from "@/i18n/navigation";
import { studioHref } from "@/lib/navigation";

/**
 * « À compléter » at the top of « Mes livres » (story 15-06): each draft of a new copy with its
 * title (« Sans titre » if none), its photo if any, « Manque : titre, prix » from its codes, the time
 * of its last save, and « Reprendre ». No draft: no panel (never an empty box).
 */
const never = () => () => {};

export function DraftsPanel({ drafts }: { drafts: DraftSummary[] }) {
  const t = useTranslations("myBooks.drafts");
  const tStudio = useTranslations("studio");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  // The relative time is the phone's clock only: on the server (and while hydrating) a blank line of the same height.
  const hydrated = useSyncExternalStore(never, () => true, () => false);
  if (!drafts.length) return null;
  return (
    <section aria-labelledby="drafts-panel-title" data-slot="drafts-panel" className="mb-8 border-t-2 border-ink pt-4">
      <h2 id="drafts-panel-title" className="flex items-baseline gap-3 font-serif text-[26px] leading-none font-normal text-ink">
        {t("title")}
        <span className="font-mono text-[13px] text-accent">{drafts.length}</span>
      </h2>
      <ul aria-label={t("label")} className="mt-2">
        {drafts.map((draft) => {
          const title = draft.title?.trim() || t("untitled");
          return (
            <li key={draft.id} data-slot="draft-row" className="flex items-center gap-4 border-b border-line py-3">
              {draft.photoUrl ? (
                // oxlint-disable-next-line nextjs/no-img-element
                <img src={draft.photoUrl} alt="" className="h-14 w-10 shrink-0 rounded-cover-spine object-cover ring-1 ring-ink/40 ring-inset" />
              ) : (
                <span aria-hidden="true" className="block h-14 w-10 shrink-0 rounded-check bg-mist ring-1 ring-line-strong ring-inset" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-xl leading-[1.1] text-ink">{title}</span>
                <span className="block text-[12.5px] text-accent-strong">
                  {draft.missing.length ? t("missing", { list: draft.missing.map((code) => tStudio(`missingShort.${code}`)).join(", ") }) : t("ready")}
                </span>
                {/* « il y a 12 s » on the server, 13 s on the phone: written once hydrated, never patched over (review round 2 P3). */}
                <span className="block min-h-[1lh] text-[12.5px] text-muted">{hydrated ? t("savedAgo", { ago: format.relativeTime(new Date(draft.updatedAt), now) }) : null}</span>
              </span>
              <Link
                href={studioHref(draft.id)}
                aria-label={t("resumeNamed", { title })}
                className={cn("inline-flex h-11 shrink-0 items-center rounded-full px-4 text-[14px] font-medium text-ink no-underline ring-1 ring-line-strong ring-inset hover:bg-surface", focusRing)}
              >
                {t("resume")}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
