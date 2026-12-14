import { OWNER_HANDOVER_REASON_MAX, OWNER_HANDOVER_REASON_MIN } from './owner-handover.dto.js';

describe('the owner’s handover reason (story 09-03)', () => {
  it('has the bounds the web checks before sending (ORDER_HANDOVER_RULES of packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const { ORDER_HANDOVER_RULES } = (await import(specifier)) as { ORDER_HANDOVER_RULES: Record<string, number> };
    expect(ORDER_HANDOVER_RULES).toEqual({ reasonMin: OWNER_HANDOVER_REASON_MIN, reasonMax: OWNER_HANDOVER_REASON_MAX });
  }, 20_000);
});
