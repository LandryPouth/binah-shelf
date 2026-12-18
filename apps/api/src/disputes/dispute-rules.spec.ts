import { DisputeDisagreeReason, DisputeReason, DisputeStatus } from '../generated/prisma/enums.js';
import { DISPUTE_DISAGREE_REASONS, DISPUTE_REASONS, DISPUTE_RULES, DISPUTE_STATUSES, disputeTextFits, tidyDisputeText } from './dispute-rules.js';

type Shared = {
  DISPUTE_REASONS: unknown;
  DISPUTE_DISAGREE_REASONS: readonly string[];
  DISPUTE_STATUSES: readonly string[];
  DISPUTE_RULES: unknown;
  tidyDisputeText: (value: string) => string;
  disputeTextFits: (value: string) => boolean;
};

const TEXTS = ['  Livre   abîmé  ', 'ligne\n\n\n\nautre ligne', 'court', '📚'.repeat(10), 'x'.repeat(1000), 'x'.repeat(1001), '   ', '\tTab   et  espaces  '];

describe('dispute rules (story 09-04): the API, the web and the database agree', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('has the same reasons, proofs, statuses and numbers as the shared table, and the database enums', async () => {
    const shared = await load();
    expect(shared.DISPUTE_REASONS).toEqual(DISPUTE_REASONS);
    expect(shared.DISPUTE_DISAGREE_REASONS).toEqual([...DISPUTE_DISAGREE_REASONS]);
    expect(shared.DISPUTE_STATUSES).toEqual([...DISPUTE_STATUSES]);
    expect(shared.DISPUTE_RULES).toEqual(DISPUTE_RULES);
    expect(Object.values(DisputeReason)).toEqual(Object.keys(DISPUTE_REASONS));
    expect(Object.values(DisputeDisagreeReason)).toEqual([...DISPUTE_DISAGREE_REASONS]);
    expect(Object.values(DisputeStatus)).toEqual([...DISPUTE_STATUSES]);
  });

  it('tidies a text the same way, and agrees on what fits: 10 to 1 000 code points', async () => {
    const shared = await load();
    for (const text of TEXTS) {
      expect(shared.tidyDisputeText(text)).toBe(tidyDisputeText(text));
      expect(shared.disputeTextFits(text)).toBe(disputeTextFits(text));
    }
    expect(disputeTextFits('📚'.repeat(10))).toBe(true);
    expect(disputeTextFits('x'.repeat(1001))).toBe(false);
    expect(disputeTextFits('court')).toBe(false);
  });
});
