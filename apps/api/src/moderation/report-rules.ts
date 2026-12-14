/**
 * « Signaler » a copy (story 10-05): the API's copy of `REPORT_REASONS`, `REPORT_RULES` and
 * `tidyReportNote` in `@binah/shared` (the API's build never compiles that package);
 * `report-rules.spec.ts` holds them equal. The migration `…_listing_reports` repeats the bounds
 * (enum `ListingReportReason`, CHECKs `ListingReport_note_length` and `ListingReport_other_has_note`).
 */
export const REPORT_REASONS = [
  'OTHER_COPY_PHOTOS',
  'MISLEADING_CONDITION',
  'PIRATED',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_NOTE_MAX = 300;

/** Trimmed, runs of spaces made one, at most one blank line in a row. */
export function tidyReportNote(value: string): string {
  return value
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
