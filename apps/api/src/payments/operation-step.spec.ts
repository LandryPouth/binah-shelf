import { stepAfterCollect, stepAfterStatus, storedAnswer } from './operation-step.js';

describe('stepAfterCollect (story 08-01): what « Payer »’s call does to its operation', () => {
  it('follows an accepted collection by its IDOPER', () => {
    expect(stepAfterCollect({ kind: 'accepted', idoper: 'OP1' })).toEqual({ to: 'ACCEPTED', idoper: 'OP1', report: false });
  });

  it('follows it too under a code that is not « inserted », and reports it (review 2)', () => {
    const answer = { kind: 'accepted', idoper: 'OP1', unexpected: { route: 'collect', etat: 500, codeInterpretation: null } } as const;
    expect(stepAfterCollect(answer)).toEqual({ to: 'ACCEPTED', idoper: 'OP1', report: true });
    expect(storedAnswer(answer)).toEqual({ kind: 'accepted', etat: 500, codeInterpretation: null });
  });

  it('a duplicate that names an operation creates and follows nothing, and is reported (review 3)', () => {
    const answer = { kind: 'duplicate', unexpected: { route: 'collect', etat: 600, codeInterpretation: null } } as const;
    expect(stepAfterCollect(answer)).toEqual({ to: 'CANCELLED', report: true });
    expect(storedAnswer(answer)).toEqual({ kind: 'duplicate', etat: 600, codeInterpretation: null });
  });

  it('never resends a timeout: UNKNOWN (G9)', () => {
    expect(stepAfterCollect('unreachable')).toEqual({ to: 'UNKNOWN', report: true });
  });

  it('ends a refusal, a duplicate, a bad number: nothing was created', () => {
    for (const kind of ['cancelled', 'duplicate', 'bad_number'] as const) expect(stepAfterCollect({ kind })).toEqual({ to: 'CANCELLED', report: false });
  });

  it('ends and reports what is ours to fix', () => {
    for (const kind of ['not_sent', 'auth', 'invalid', 'ceiling', 'balance'] as const) expect(stepAfterCollect({ kind })).toEqual({ to: 'CANCELLED', report: true });
    expect(stepAfterCollect({ kind: 'modem_liquidity', max: 5000 })).toEqual({ to: 'CANCELLED', report: true });
  });

  it('never reads an answer it cannot place as a success: UNKNOWN, reported', () => {
    expect(stepAfterCollect({ kind: 'succeeded' })).toEqual({ to: 'UNKNOWN', report: true });
    expect(stepAfterCollect({ kind: 'unknown', raw: { route: 'collect', etat: 999, codeInterpretation: null } })).toEqual({ to: 'UNKNOWN', report: true });
  });
});

describe('stepAfterStatus (story 08-01): what the job’s read does', () => {
  it('pays on 400, waits on 401/402, ends on 403', () => {
    expect(stepAfterStatus({ kind: 'succeeded' }).to).toBe('SUCCEEDED');
    expect(stepAfterStatus({ kind: 'pending' }).to).toBe('PENDING');
    expect(stepAfterStatus({ kind: 'cancelled' }).to).toBe('CANCELLED');
  });

  it('reads again on no news; reports what it cannot read, never as paid or failed', () => {
    expect(stepAfterStatus('unreachable')).toEqual({ to: 'WAIT', report: false });
    expect(stepAfterStatus({ kind: 'not_found' })).toEqual({ to: 'WAIT', report: true });
    expect(stepAfterStatus({ kind: 'unknown', raw: { route: 'status', etat: null, codeInterpretation: null } })).toEqual({ to: 'WAIT', report: true });
  });
});

describe('storedAnswer: the row keeps the kind and the safe code only', () => {
  it('drops the IDOPER (kept in its own column) and keeps an unknown answer’s codes', () => {
    expect(storedAnswer({ kind: 'accepted', idoper: 'OP1' })).toEqual({ kind: 'accepted' });
    expect(storedAnswer({ kind: 'unknown', raw: { route: 'status', etat: 777, codeInterpretation: 'NEW_CODE' } })).toEqual({ kind: 'unknown', route: 'status', etat: 777, codeInterpretation: 'NEW_CODE' });
    expect(storedAnswer('unreachable')).toEqual({ kind: 'unreachable' });
  });
});
