import { ownerShortName } from './shop-suspension.service.js';

describe('ownerShortName (story 10-03): the guichet shows a first name and an initial, never more', () => {
  it.each([
    ['Aïcha Ndongo', 'Aïcha N.'],
    ['  Jean   Marc  Ébodé ', 'Jean É.'],
    ['Landry', 'Landry'],
    ['marie ékambi', 'marie É.'],
    ['', null],
    ['   ', null],
    [null, null],
  ])('%j → %j', (name, short) => {
    expect(ownerShortName(name)).toBe(short);
  });
});
