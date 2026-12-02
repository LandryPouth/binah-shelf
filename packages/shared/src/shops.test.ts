import { describe, expect, it } from 'vitest';
import { SHOP_TEXT_FORBIDDEN, shopNameHasSlug } from './shops.ts';

describe('shop application text', () => {
  it('a name gives a slug only with a Latin letter or a digit, accents and ligatures included', () => {
    for (const name of ['Éclat', 'Œuvres', 'Librairie 237', '２３７', 'Ｐage']) expect(shopNameHasSlug(name)).toBe(true);
    for (const name of ['!!!', 'Βιβλία', 'مكتبة', '书店', '— · —']) expect(shopNameHasSlug(name)).toBe(false);
  });

  it('control and format characters are forbidden; accents and apostrophes are not', () => {
    for (const text of ['Page\u0000Neuve', 'Page\u001bNeuve', 'Page​Neuve', 'Page‮Neuve', '⁦Bastos']) expect(SHOP_TEXT_FORBIDDEN.test(text)).toBe(true);
    for (const text of ['Page Neuve', 'Librairie d’Akwa', 'Mvog-Ada', 'Éclat']) expect(SHOP_TEXT_FORBIDDEN.test(text)).toBe(false);
  });
});

describe('storefront change texts (story 03-07)', () => {
  it('« À propos » keeps its paragraphs and drops the noise around them', async () => {
    const { tidyAbout } = await import('./shops.ts');
    expect(tidyAbout('  Une   librairie\r\n\r\n\r\n\r\nde  quartier.  \n')).toBe('Une librairie\n\nde quartier.');
    expect(tidyAbout('\t\n ')).toBe('');
  });

  it('« À propos » refuses hidden characters but not a line break', async () => {
    const { STORE_ABOUT_FORBIDDEN } = await import('./shops.ts');
    expect(STORE_ABOUT_FORBIDDEN.test('Ligne\nautre ligne')).toBe(false);
    for (const hidden of ['\u0000', '​', '‮', '\t', '\r']) expect(STORE_ABOUT_FORBIDDEN.test(`a${hidden}b`)).toBe(true);
  });
});
