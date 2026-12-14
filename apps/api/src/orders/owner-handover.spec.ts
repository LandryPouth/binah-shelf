import { OWNER_HANDOVER_REASON_MAX, OWNER_HANDOVER_REASON_MIN } from './owner-handover.dto.js';

describe('the owner’s handover reason (story 09-03)', () => {
  it('has the bounds the web checks before sending (ORDER_HANDOVER_RULES of packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const specifier = '@binah/shared';
    const { ORDER_HANDOVER_RULES } = (await import(specifier)) as { ORDER_HANDOVER_RULES: Record<string, number> };
    expect(ORDER_HANDOVER_RULES).toEqual({ reasonMin: OWNER_HANDOVER_REASON_MIN, reasonMax: OWNER_HANDOVER_REASON_MAX });
  }, 20_000);
});

describe('the owner’s handover needs the « Colis remis » hook (review 3, P3)', () => {
  it('refuses to confirm without it, before any transaction opens', async () => {
    const { OwnerHandover } = await import('./owner-handover.service.js');
    const $transaction = vi.fn();
    const record = vi.fn();
    const desk = new OwnerHandover({ $transaction } as never, { record } as never);
    await expect(desk.confirm('admin-1', 'BNH-1612-0042', 'client sans téléphone')).rejects.toThrow(/handed-over hook is not registered/);
    expect($transaction).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('with the hook registered, the same call opens the transaction', async () => {
    const { OwnerHandover } = await import('./owner-handover.service.js');
    const $transaction = vi.fn(async () => ({ refused: new Error('stop here') }));
    const desk = new OwnerHandover({ $transaction } as never, { record: vi.fn() } as never);
    desk.onHandedOver(vi.fn());
    await expect(desk.confirm('admin-1', 'BNH-1612-0042', 'client sans téléphone')).rejects.toThrow('stop here');
    expect($transaction).toHaveBeenCalledTimes(1);
  });
});
