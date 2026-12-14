import { ListingReportReason } from '../generated/prisma/enums.js';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  tidyReportNote,
} from './report-rules.js';

type Shared = {
  REPORT_REASONS: readonly string[];
  REPORT_RULES: { noteMax: number };
  tidyReportNote: (value: string) => string;
  reportNoteFits: (reason: string, note: string) => boolean;
};

const NOTES = [
  '  Photos   prises  ailleurs  ',
  'ligne\n\n\n\nautre',
  ' a \n b ',
  '📚 livre',
  'x'.repeat(301),
  '\tTab nbsp',
  '   ',
];

describe('report rules (story 10-05): the API, the web and the database agree', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('has the same reasons, in the same order, as the shared list and the database enum', async () => {
    const shared = await load();
    expect(shared.REPORT_REASONS).toEqual([...REPORT_REASONS]);
    expect(Object.values(ListingReportReason)).toEqual([...REPORT_REASONS]);
    expect(shared.REPORT_RULES).toEqual({ noteMax: REPORT_NOTE_MAX });
  });

  it('tidies a note the same way, and agrees on what fits: OTHER needs one, 300 at most', async () => {
    const shared = await load();
    for (const note of NOTES) {
      expect(shared.tidyReportNote(note)).toBe(tidyReportNote(note));
      const length = Array.from(tidyReportNote(note)).length;
      expect(shared.reportNoteFits('PIRATED', note)).toBe(
        length <= REPORT_NOTE_MAX,
      );
      expect(shared.reportNoteFits('OTHER', note)).toBe(
        length > 0 && length <= REPORT_NOTE_MAX,
      );
    }
  });
});
