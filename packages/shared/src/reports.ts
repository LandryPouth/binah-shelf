import { charLength } from "./text.ts";

/**
 * « Signaler » a copy (story 10-05): the four reasons a reader picks, in the order the overlay lists
 * them, and the bounds of the note, as the API checks them (`apps/api/src/moderation/report-rules.ts`;
 * `report-rules.spec.ts` holds them equal). The note is required for `OTHER`, trimmed and its spaces
 * collapsed before it is counted, in code points.
 */
export const REPORT_REASONS = [
  "OTHER_COPY_PHOTOS",
  "MISLEADING_CONDITION",
  "PIRATED",
  "OTHER",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_RULES = { noteMax: 300 } as const;

/** The note as the API keeps it: trimmed, runs of spaces made one (line breaks kept, at most one blank line). */
export function tidyReportNote(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whether `note` may be sent with `reason`: at most `noteMax` characters, and not empty for `OTHER`. */
export function reportNoteFits(reason: ReportReason, note: string): boolean {
  const length = charLength(tidyReportNote(note));
  return length <= REPORT_RULES.noteMax && (reason !== "OTHER" || length > 0);
}
