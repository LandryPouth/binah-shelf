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
