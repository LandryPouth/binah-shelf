"use client";

import type { FactsReportRow } from "@binah/openapi-client";
import { REFERENCE_RULES } from "@binah/shared";
import { Button } from "@binah/ui/components/button";
import { Label } from "@binah/ui/components/label";
import { Overlay } from "@binah/ui/components/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@binah/ui/components/select";
import { Textarea } from "@binah/ui/components/textarea";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { toast } from "sonner";
import { fieldClass, TextField } from "@/components/auth/fields";
import { correctFacts, tidyReason } from "@/lib/admin-shops";

/** The languages offered (ISO 639-1), as in the studio; another one already set is kept. */
const LANGUAGES = ["fr", "en"] as const;
const NONE = "none";
/** The reason, at most (the API's `FACTS_REASON_MAX`). */
const REASON_MAX = 500;

const whole = (text: string) => (/^\d{1,5}$/.test(text.trim()) ? Number(text.trim()) : null);

/**
 * « Corriger » a « Fiche à corriger » (story 15-07): the book's facts as Binah will show them to
 * every shop, and why (required, journaled). The work's title, author and language change for
 * every edition (its link stays); the edition of this ISBN takes the rest.
 */
export function FactsCorrection({ row, open, onOpenChange, onDone }: { row: FactsReportRow; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const t = useTranslations("adminDesk.sheets");
  const tDesk = useTranslations("adminDesk");
  const id = useId();
  const [values, setValues] = useState({
    title: row.facts.title ?? "",
    author: row.facts.author ?? "",
    publisher: row.facts.publisher ?? "",
    year: row.facts.publishedYear === null ? "" : String(row.facts.publishedYear),
    pages: row.facts.pages === null ? "" : String(row.facts.pages),
    language: row.facts.language,
    reason: "",
  });
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }));
  const year = whole(values.year);
  const pages = whole(values.pages);
  const problems = {
    title: !values.title.trim(),
    author: !values.author.trim(),
    year: values.year.trim() !== "" && (year === null || year < REFERENCE_RULES.yearMin || year > REFERENCE_RULES.yearMax),
    pages: values.pages.trim() !== "" && (pages === null || pages < REFERENCE_RULES.pagesMin || pages > REFERENCE_RULES.pagesMax),
    reason: !tidyReason(values.reason),
  };
  const languages: string[] = values.language && !(LANGUAGES as readonly string[]).includes(values.language) ? [...LANGUAGES, values.language] : [...LANGUAGES];

  async function save() {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setBusy(true);
    const outcome = await correctFacts(row.isbn13, {
      title: values.title.trim(),
      author: values.author.trim(),
      publisher: values.publisher.trim() || null,
      publishedYear: year,
      pages,
      language: values.language,
      reason: tidyReason(values.reason),
    });
    setBusy(false);
    if (outcome.ok) {
      toast.success(t("correctedToast", { title: values.title.trim() }));
      onDone();
    } else toast[outcome.error === "notPending" ? "info" : "error"](tDesk(`errors.${outcome.error}`));
  }

  const error = (field: keyof typeof problems) =>
    tried && problems[field] ? (
      <p id={`${id}-${field}-error`} role="alert" className="mt-1.5 text-[13px] text-danger">
        {t(`form.errors.${field}`)}
      </p>
    ) : null;

  return (
    <Overlay
      open={open}
      onOpenChange={onOpenChange}
      closeLabel={t("form.close")}
      title={t("form.title")}
      description={row.editionsOfWork > 1 ? t("form.editions", { count: row.editionsOfWork }) : t("form.description")}
      wide
      footer={
        <div className="flex w-full flex-col gap-2.5 desktop:flex-row-reverse">
          <Button type="button" variant="ink" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()} className="h-12 w-full text-[15px] desktop:w-auto">
            {t("form.save")}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)} className="h-12 w-full text-[15px] desktop:w-auto">
            {t("form.cancel")}
          </Button>
        </div>
      }
    >
      <p className="font-mono text-[13px] text-muted">{t("isbn", { isbn: row.isbn13 })}</p>
      <div className="mt-3 grid grid-cols-1 gap-x-3.5 gap-y-4 wide:grid-cols-2">
        <TextField id={`${id}-title`} label={t("fields.title")} value={values.title} maxLength={REFERENCE_RULES.titleMax} onChange={(e) => set({ title: e.target.value })} invalid={tried && problems.title} describedBy={`${id}-title-error`}>
          {error("title")}
        </TextField>
        <TextField id={`${id}-author`} label={t("fields.author")} value={values.author} maxLength={REFERENCE_RULES.authorMax} onChange={(e) => set({ author: e.target.value })} invalid={tried && problems.author} describedBy={`${id}-author-error`}>
          {error("author")}
        </TextField>
        <TextField id={`${id}-publisher`} label={t("fields.publisher")} value={values.publisher} maxLength={REFERENCE_RULES.publisherMax} onChange={(e) => set({ publisher: e.target.value })} />
        <TextField id={`${id}-year`} label={t("fields.publishedYear")} inputMode="numeric" className="font-mono" value={values.year} maxLength={6} onChange={(e) => set({ year: e.target.value })} invalid={tried && problems.year} describedBy={`${id}-year-error`}>
          {error("year")}
        </TextField>
        <TextField id={`${id}-pages`} label={t("fields.pages")} inputMode="numeric" className="font-mono" value={values.pages} maxLength={6} onChange={(e) => set({ pages: e.target.value })} invalid={tried && problems.pages} describedBy={`${id}-pages-error`}>
          {error("pages")}
        </TextField>
        <div>
          <Label id={`${id}-language-label`} htmlFor={`${id}-language`} className="mb-2 text-[13px] text-ink-2">
            {t("fields.language")}
          </Label>
          <Select value={values.language ?? NONE} onValueChange={(value) => set({ language: value === NONE ? null : value })}>
            <SelectTrigger id={`${id}-language`} aria-labelledby={`${id}-language-label`} className={cn(fieldClass, "w-full data-[size=default]:h-12")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {languages.map((language) => (
                <SelectItem key={language} value={language}>
                  {(LANGUAGES as readonly string[]).includes(language) ? t(`languages.${language as (typeof LANGUAGES)[number]}`) : language}
                </SelectItem>
              ))}
              <SelectItem value={NONE}>{t("languages.none")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="mt-4">
        <Label htmlFor={`${id}-reason`} className="mb-2 text-[13px] text-ink-2">
          {t("form.reason")}
        </Label>
        <Textarea
          id={`${id}-reason`}
          value={values.reason}
          maxLength={REASON_MAX}
          onChange={(e) => set({ reason: e.target.value })}
          aria-required
          aria-invalid={(tried && problems.reason) || undefined}
          aria-describedby={`${id}-reason-error`}
          className="min-h-20"
        />
        {error("reason")}
      </div>
    </Overlay>
  );
}
