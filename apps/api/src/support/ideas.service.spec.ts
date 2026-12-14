import { firstNameAndInitial } from './ideas.service.js';

/** Story 10-01: the desk names an author by first name and initial, never in full. */
describe('firstNameAndInitial', () => {
  it.each([
    ['Aïcha Ngono', 'Aïcha N.'],
    ['  Jean   Paul  Mbarga ', 'Jean M.'],
    ['Éric élanga', 'Éric É.'],
    ['Mireille', 'Mireille'],
    ['   ', ''],
  ])('%j reads %j', (name, expected) => {
    expect(firstNameAndInitial(name)).toBe(expected);
  });
});
