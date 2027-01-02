import { publicSignature } from './public-signature.js';

const EMAIL = 'someone@example.cm';

describe('the signature of a public rating (story 18-04, review 1 P2-1)', () => {
  it.each([
    ['Aïcha Ngono', 'Aïcha N.'],
    ['Aïcha', 'Aïcha'],
    ['  Aïcha   Ngono  ', 'Aïcha N.'],
    ['J. P. Mballa', 'J. M.'],
    ['J.-P. Mballa', 'J.-P. M.'],
    ['J.P. Mballa', 'J.P. M.'],
    ['Jean-Baptiste N’Kolo', 'Jean-Baptiste N.'],
    ["Marie-Ève d'Arc", 'Marie-Ève D.'],
    ['Éléonore Abéna épouse Essomba', 'Éléonore E.'],
    ['Paul Biyong Jr.', 'Paul J.'],
    // A zero-width character never reaches the page.
    ['Aï\u200Bcha Ngono', 'Aïcha N.'],
  ])('%j is signed %j', (name, signature) => {
    expect(publicSignature(name, EMAIL)).toBe(signature);
  });

  it.each([
    'wa.me/237699123456',
    'wa.me/aicha',
    't.me',
    'aicha@exemple.cm',
    'aicha＠exemple',
    '@aicha',
    '699123456',
    '6 99 12 34 56',
    'Aïcha 2',
    'Aïcha ①',
    '<b>x</b>',
    'Aïcha <3',
    'Aïcha : écris-moi',
    'Aïcha/Ngono',
    'aicha.ngono',
    'Aïcha N.gono',
    'monsite . cm',
    'www Aïcha www.aicha',
    'ig aicha_bello9',
    '',
    '   ',
    '\u200B',
    '!!! ???',
    '...',
    '★ ★',
  ])('%j is not published', (name) => {
    expect(publicSignature(name, EMAIL)).toBeNull();
  });

  // A nameless social account is named after its email's local part (`social-accounts.service.ts`),
  // and nothing records which names came that way: a name equal to it is not published.
  it.each([
    ['aichabello', 'aichabello@gmail.com'],
    ['AichaBello', 'aichabello@gmail.com'],
    ['marie_claire', 'marie_claire@yahoo.fr'],
    ['aicha+livres', 'aicha+livres@gmail.com'],
  ])('%j, the local part of %j, is not published', (name, email) => {
    expect(publicSignature(name, email)).toBeNull();
  });

  it('a name that only looks like the address is kept', () => {
    expect(publicSignature('Aïcha Ngono', 'aichangono@gmail.com')).toBe('Aïcha N.');
    expect(publicSignature('Aïcha', 'aicha@gmail.com')).toBe('Aïcha');
  });
});
