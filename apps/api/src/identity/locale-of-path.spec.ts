import { localeOfPath } from './locale.js';

describe('localeOfPath: the page a social sign-in started from names the language (12-02 review round 2)', () => {
  it('reads the language prefix of a web path', () => {
    expect(['/en/account', '/fr', '/en', '/en?x=1', '/fr#top'].map(localeOfPath)).toEqual(['en', 'fr', 'en', 'en', 'fr']);
  });

  it('names nothing for a path without one, or a look-alike', () => {
    expect(['/', '/shelf', '/english', '/enx/a', undefined, ''].map(localeOfPath)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
  });
});
