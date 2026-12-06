"use client";

import type { MergeLevel, ReferenceDetail, SellerEdition } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { Input } from "@binah/ui/components/input";
import { Label } from "@binah/ui/components/label";
import { ToggleGroup, ToggleGroupItem } from "@binah/ui/components/toggle-group";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { fieldClass } from "@/components/auth/fields";
import { searchMergeTargets } from "@/lib/admin-references";

const sectionTitle = "font-mono text-[11.5px] font-medium tracking-[0.05em] text-muted uppercase";
const chipClass =
  "h-11 rounded-full border-line bg-surface px-4 text-[14px] font-medium text-ink-2 data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper data-[state=on]:hover:bg-ink data-[state=on]:hover:text-paper";

/**
 * « Fusionner » (story 04-05): the level (« Même édition » into an approved edition, « Autre
 * édition de ce livre » under an approved work, a new book only), the suggested duplicate when it
 * is approved, and a search of the approved catalogue (the API answers nothing else). The choice
 * goes up; the detail confirms it with an AlertOverlay.
 */
export function MergePicker({
  detail,
  chosen,
  onChoose,
}: {
  detail: ReferenceDetail;
  chosen: { level: MergeLevel; edition: SellerEdition } | null;
  onChoose: (level: MergeLevel, edition: SellerEdition) => void;
}) {
  const t = useTranslations("adminDesk.reference.mergePicker");
  const desk = useTranslations("adminDesk");
  const id = useId();
  const [level, setLevel] = useState<MergeLevel>(chosen?.level ?? "EDITION");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SellerEdition[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const dup = detail.duplicate;
  const suggested: SellerEdition | null =
    dup && dup.status === "APPROVED"
      ? { id: dup.editionId, workId: dup.workId, title: dup.title, author: dup.author, publisher: dup.publisher, format: dup.format, publishedYear: dup.publishedYear, isbn: dup.isbn, language: null, rayon: null, pages: null, status: "APPROVED" }
      : null;

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (!query.trim() || searching) return;
    setSearching(true);
    const outcome = await searchMergeTargets(query.trim());
    setSearching(false);
    setFailed(outcome.ok ? null : desk(`errors.${outcome.error}`));
    setResults(outcome.ok ? outcome.items : []);
  }

  function pickLevel(value: string) {
    if (value !== "EDITION" && value !== "WORK") return;
    setLevel(value);
    if (chosen) onChoose(value, chosen.edition);
  }

  const option = (edition: SellerEdition) => {
    const on = chosen?.edition.id === edition.id;
    return (
      <li key={edition.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
        <span className="min-w-0">
          <span className="block font-serif text-lg leading-tight break-words">{edition.title}</span>
          <span className="block text-[13px] break-words text-muted">
            {[edition.author, edition.publisher, edition.publishedYear, edition.isbn].filter(Boolean).join(" · ")}
          </span>
        </span>
        <Button type="button" variant={on ? "ink" : "outline"} className="h-11 shrink-0 px-4 text-[14px]" aria-pressed={on} onClick={() => onChoose(level, edition)}>
          {on ? t("chosen") : t("choose")}
        </Button>
      </li>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <h3 id={`${id}-title`} className={sectionTitle}>
        {t("title")}
      </h3>
      <div>
        <p id={`${id}-level`} className="text-[13px] text-ink-2">
          {t("level")}
        </p>
        <ToggleGroup type="single" value={level} onValueChange={pickLevel} spacing={2} aria-labelledby={`${id}-level`} className="mt-2 flex-wrap">
          <ToggleGroupItem value="EDITION" variant="outline" className={chipClass}>
            {t("levels.EDITION")}
          </ToggleGroupItem>
          <ToggleGroupItem value="WORK" variant="outline" className={chipClass} disabled={!detail.newWork}>
            {t("levels.WORK")}
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="mt-1.5 text-[13px] text-muted">{detail.newWork ? t(`levelHints.${level}`) : t("workLevelOff")}</p>
      </div>
      {suggested ? (
        <div>
          <p className="text-[13px] text-ink-2">{t("suggested")}</p>
          <ul>{option(suggested)}</ul>
        </div>
      ) : null}
      <form onSubmit={search} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Label htmlFor={`${id}-q`} className="text-[13px] font-normal text-ink-2">
            {t("search")}
          </Label>
          <Input id={`${id}-q`} type="search" value={query} placeholder={t("searchHint")} onChange={(event) => setQuery(event.target.value)} className={`mt-1.5 ${fieldClass}`} />
        </div>
        <Button type="submit" variant="outline" className="h-12 px-4 text-[14px]" disabled={searching} aria-busy={searching || undefined}>
          {t("searchSubmit")}
        </Button>
      </form>
      <div aria-live="polite">
        {failed ? <p className="text-danger">{failed}</p> : null}
        {results && !failed ? (
          results.length === 0 ? (
            <p className="text-muted">{t("none")}</p>
          ) : (
            <div>
              <p className="text-[13px] text-ink-2">{t("results")}</p>
              <ul>{results.filter((edition) => edition.id !== suggested?.id).map(option)}</ul>
            </div>
          )
        ) : null}
      </div>
    </section>
  );
}
