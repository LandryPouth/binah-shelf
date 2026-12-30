import { PayingNumberLimit } from './paying-number-limit.js';

const NUMBER = '671731430';
const HOUR = 3_600_000;

describe('PayingNumberLimit (story 08-01, review 2): who may still ask a number to pay', () => {
  it('one account asks a number 3 times an hour, and leaves room for its owner; 5 whatever the account', () => {
    const limit = new PayingNumberLimit();
    for (let i = 0; i < 3; i++) limit.take('stranger', NUMBER, 0);
    expect(() => limit.take('stranger', NUMBER, 1)).toThrow(expect.objectContaining({ code: 'RATE_LIMITED', details: { limit: 'payingNumber' } }));
    limit.take('owner', NUMBER, 1);
    limit.take('owner', NUMBER, 1);
    expect(() => limit.take('owner', NUMBER, 1)).toThrow();
    expect(() => limit.take('stranger', '671731421', 1)).not.toThrow();
  });

  it('a place given back, or refused, never counts; each one is free again after an hour', () => {
    const limit = new PayingNumberLimit();
    for (let i = 0; i < 10; i++) limit.take('reader', NUMBER, 0)();
    for (let i = 0; i < 3; i++) limit.take('reader', NUMBER, 0);
    for (let i = 0; i < 10; i++) expect(() => limit.take('reader', NUMBER, HOUR - 1)).toThrow();
    expect(() => limit.take('reader', NUMBER, HOUR)).not.toThrow();
  });
});
